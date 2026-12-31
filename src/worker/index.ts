import { changePassword, login, logout, me, register } from "./routes/auth";
import { deleteAccount, getAccount } from "./routes/account";
import { confirmEmail, requestReset, resetPassword, setEmail } from "./routes/email";
import { googleCallback, googleSignup, googleStart, unlinkGoogle } from "./routes/google";
import { randomPhrase } from "./routes/phrases";
import { leaderboard, profile } from "./routes/boards";
import { practice } from "./routes/practice";
import { challenge, personalBest, phraseRecords, soloResult } from "./routes/solo";
import { dailyBoard } from "./routes/daily";
import { getStable, saveStable } from "./routes/stable";
import { rankedLeave, rankedQueue, rankedStatus } from "./routes/ranked";
import { addFriend, dismissInvite, friendsInRoom, inviteFriend, listFriends, removeFriend } from "./routes/friends";
import { enterRoom, listRooms } from "./routes/rooms";
import { handleRoomSocket } from "./routes/room-socket";
import { gc, rolloverSeasons } from "./jobs/seasons";
import type { Matchmaker } from "./do/Matchmaker";
import type { RaceRoom } from "./do/RaceRoom";
import { refuseNewRoom } from "./lib/capacity";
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
  /** Sin estas llaves, la página no ofrece Google ni el correo. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  APP_ORIGIN: string;
  /** Con cuántas personas conectadas se dejan de abrir salas. */
  MAX_ONLINE?: string;
  /** Solo en local: Google y Resend simulados (scripts/fake-services.ts). */
  SERVICES_BASE?: string;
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
          const full = await refuseNewRoom(env);
          if (full) return full;
          const code = newRoomCode();
          track(env, "room_create");
          return json({ roomCode: code });
        }

        case "GET /api/rooms":
          return await listRooms(env, await getSessionUser(env, request, ctx));
        case "POST /api/rooms/enter":
          return await enterRoom(request, env, await getSessionUser(env, request, ctx));

        case "GET /api/friends":
        case "GET /api/friends/room":
        case "POST /api/friends/invite":
        case "POST /api/friends/dismiss":
        case "POST /api/friends/add":
        case "POST /api/friends/remove": {
          const user = await getSessionUser(env, request, ctx);
          if (!user) return fail(401, "Para tener amigos necesitas una cuenta.");
          if (route === "GET /api/friends") return await listFriends(url, env, user);
          if (route === "GET /api/friends/room") return await friendsInRoom(url, env, user);
          if (route === "POST /api/friends/invite") return await inviteFriend(request, env, user);
          if (route === "POST /api/friends/dismiss") return await dismissInvite(request, env, user);
          return route === "POST /api/friends/add" ? await addFriend(request, env, user) : await removeFriend(request, env, user);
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
          return await register(request, env, ctx);
        case "POST /api/auth/login":
          return await login(request, env);
        case "POST /api/auth/logout":
          return await logout(request, env);

        case "GET /api/auth/me":
          return me(request, env, await getSessionUser(env, request, ctx));

        case "POST /api/auth/recover":
          return await requestReset(request, env, ctx);
        case "POST /api/auth/reset":
          return await resetPassword(request, env, ctx);
        case "POST /api/auth/email/confirm":
          return await confirmEmail(request, env, ctx);
        case "POST /api/auth/google":
          return await googleStart(request, env, await getSessionUser(env, request, ctx));
        case "GET /api/auth/google/callback":
          return await googleCallback(request, env, ctx, await getSessionUser(env, request, ctx));
        case "POST /api/auth/google/signup":
          return await googleSignup(request, env, ctx);

        case "GET /api/auth/account":
        case "POST /api/auth/email":
        case "POST /api/auth/delete":
        case "POST /api/auth/google/unlink":
        case "POST /api/auth/password": {
          const user = await getSessionUser(env, request, ctx);
          if (!user) return fail(401, "Necesitas iniciar sesión.");
          if (route === "GET /api/auth/account") return await getAccount(env, user);
          if (route === "POST /api/auth/email") return await setEmail(request, env, user);
          if (route === "POST /api/auth/delete") return await deleteAccount(request, env, user);
          if (route === "POST /api/auth/google/unlink") return await unlinkGoogle(request, env, ctx, user);
          return await changePassword(request, env, ctx, user);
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
