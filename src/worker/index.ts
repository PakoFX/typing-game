import { changePassword, login, logout, me, register } from "./routes/auth";
import { randomPhrase } from "./routes/phrases";
import { leaderboard, profile } from "./routes/boards";
import { practice } from "./routes/practice";
import { challenge, personalBest, phraseRecords, soloResult } from "./routes/solo";
import { dailyBoard } from "./routes/daily";
import { getStable, saveStable } from "./routes/stable";
import { rankedLeave, rankedQueue, rankedStatus } from "./routes/ranked";
import { handleRoomSocket } from "./routes/room-socket";
import { gc, rolloverSeasons } from "./jobs/seasons";
import type { Matchmaker } from "./do/Matchmaker";
import type { RaceRoom } from "./do/RaceRoom";
import { track } from "./lib/metrics";
import { checkOrigin, fail, json } from "./lib/http";
import { getSessionUser } from "./lib/session";
import { roomCode as newRoomCode } from "../shared/ids";

export { RaceRoom } from "./do/RaceRoom";
export { Matchmaker } from "./do/Matchmaker";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  RACE_ROOM: DurableObjectNamespace<RaceRoom>;
  MATCHMAKER: DurableObjectNamespace<Matchmaker>;
  /** Opcional: en local puede no estar configurado. */
  METRICS?: AnalyticsEngineDataset;
  /** Solo lo usa el cron de frases (fase 8). */
  GEMINI_API_KEY?: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    const isSocket = url.pathname === "/ws/room";
    if (!isSocket && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    // Antes que nada: ninguna petición que muta estado pasa sin Origin propio.
    if (!checkOrigin(request)) return fail(403, "origen_no_valido");

    try {
      if (isSocket) return await handleRoomSocket(request, env, ctx);

      const route = `${request.method} ${url.pathname}`;

      switch (route) {
        case "GET /api/health":
          return Response.json({ ok: true, phase: 4 });

        case "POST /api/rooms": {
          const code = newRoomCode();
          track(env, "room_create");
          return json({ roomCode: code });
        }

        case "GET /api/phrases/random":
          return await randomPhrase(request, env, ctx);

        case "GET /api/leaderboard":
          return await leaderboard(request, env);
        case "GET /api/profile":
          return await profile(request, env, await getSessionUser(env, request, ctx));

        case "GET /api/practice":
          return await practice(request, env, await getSessionUser(env, request, ctx));
        case "GET /api/ghosts/challenge":
          return await challenge(request, env);
        case "GET /api/daily":
          return await dailyBoard(env, await getSessionUser(env, request, ctx));
        case "GET /api/stable":
          return await getStable(env, await getSessionUser(env, request, ctx));
        case "POST /api/stable":
          return await saveStable(request, env, await getSessionUser(env, request, ctx));

        case "GET /api/ghosts/pb":
          return await personalBest(request, env, await getSessionUser(env, request, ctx));
        case "GET /api/ghosts/records":
          return await phraseRecords(request, env);
        case "POST /api/ranked/queue":
          return await rankedQueue(env, await getSessionUser(env, request, ctx));
        case "GET /api/ranked/status":
          return await rankedStatus(env, await getSessionUser(env, request, ctx));
        case "POST /api/ranked/leave":
          return await rankedLeave(env, await getSessionUser(env, request, ctx));

        case "POST /api/solo/result":
          return await soloResult(request, env, await getSessionUser(env, request, ctx));

        case "POST /api/auth/register":
          return await register(request, env);
        case "POST /api/auth/login":
          return await login(request, env);
        case "POST /api/auth/logout":
          return await logout(request, env);

        case "GET /api/auth/me":
          return me(request, await getSessionUser(env, request, ctx));

        case "POST /api/auth/password": {
          const user = await getSessionUser(env, request, ctx);
          if (!user) return fail(401, "Necesitas iniciar sesión.");
          return await changePassword(request, env, user);
        }

        default:
          return fail(404, "not_found");
      }
    } catch (err) {
      console.error("api error", url.pathname, err);
      return fail(500, "Algo falló en el servidor. Intenta de nuevo.");
    }
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        console.log(await rolloverSeasons(env));
        console.log(await gc(env));
      })(),
    );
  },
} satisfies ExportedHandler<Env>;
