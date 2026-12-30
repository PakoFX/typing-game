import type { Env } from "../index";

/** Las de ranked van aparte: nadie puede abrir antes una con el código que emparejó el Matchmaker. */
export const roomStub = (env: Env, code: string, ranked: boolean) =>
  env.RACE_ROOM.get(env.RACE_ROOM.idFromName(ranked ? `ranked:${code}` : code));
