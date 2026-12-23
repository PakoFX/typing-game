/**
 * Se une a una sala como un jugador aparte y teclea a ritmo constante.
 *
 * Existe porque desde el mismo navegador no se puede simular un segundo
 * jugador: comparte la cookie de sesión y reclama el mismo slot. Este proceso
 * no lleva cookies, así que entra como invitado nuevo.
 *
 * Uso: bun run scripts/join-as.ts <SALA> [nombre] [caracteres] [ms/char]
 */
import type { ServerMessage } from "../src/shared/protocol";
import { openRoomSocket, sleep } from "./lib/client";

const BASE = "http://127.0.0.1:8787";
const [room, name = "Rival", chars = "40", pace = "70"] = process.argv.slice(2);
if (!room) throw new Error("Falta el código de sala");

const ws = openRoomSocket({ base: BASE, room, name });

ws.addEventListener("open", () => console.log(`${name}: conectado a ${room}`));

ws.addEventListener("message", async (e: MessageEvent) => {
  const msg = JSON.parse(String(e.data)) as ServerMessage;

  if (msg.t === "welcome") console.log(`${name}: slot ${msg.you.slot}`);

  if (msg.t === "countdown") {
    const texto: string = msg.text;
    const puntos = Array.from(texto);
    const limite = Math.min(Number(chars), puntos.length);
    await sleep(msg.startAt - msg.serverTime + 300);
    console.log(`${name}: tecleando ${limite} caracteres`);

    let n = 1;
    for (let i = 0; i < limite; i++) {
      ws.send(JSON.stringify({
        t: "keys",
        epoch: msg.epoch,
        n: n++,
        ev: [Number(pace), puntos[i]!.codePointAt(0)!],
      }));
      await sleep(Number(pace));
    }
    console.log(`${name}: parado en ${limite}`);
  }

  if (msg.t === "roundEnd") {
    console.log(`${name}: fin de ronda`);
    for (const r of msg.results) {
      console.log(`   ${r.rank}º ${r.nickname.padEnd(10)} ${r.status.padEnd(12)} ${r.points} pts`);
    }
  }
});

// Se mantiene vivo hasta que lo maten.
await new Promise(() => {});
