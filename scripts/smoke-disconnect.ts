/**
 * Desconexión brusca a media carrera: uno termina, al otro se le cae el socket
 * sin mandar `leave`. La ronda debe cerrarse igual y el caído quedar detrás.
 *
 * Uso: bun run scripts/smoke-disconnect.ts
 */
import { connectRoom, sleep } from "./lib/client";

const BASE = "http://127.0.0.1:8787";

let fallos = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`  ${ok ? "PASA" : "FALLA"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) fallos++;
};

const roomData = (await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { Origin: BASE } })
  .then((r) => r.json())) as { roomCode: string };
const room = roomData.roomCode;

console.log(`\nSala ${room}\n`);
const ana = await connectRoom({ base: BASE, room, name: "Ana", create: true });
const beto = await connectRoom({ base: BASE, room, name: "Beto" });
await sleep(400);

ana.send({ t: "settings", settings: { totalRounds: 1, timeLimitSeconds: 0 } });
await sleep(200);
ana.send({ t: "start" });

const cd = await ana.waitFor("countdown");
await sleep(cd.startAt - cd.serverTime + 400);
const texto: string = cd.text;
const chars = Array.from(texto);

// Beto avanza un poco y luego se le cae el socket sin avisar.
let nBeto = 1;
for (let i = 0; i < Math.min(20, chars.length); i++) {
  beto.send({
    t: "keys",
    epoch: cd.epoch,
    n: nBeto++,
    ev: [60, chars[i]!.codePointAt(0)!],
  });
  await sleep(60);
}

// Ana termina la frase entera.
let nAna = 1;
for (let i = 0; i < chars.length; i += 6) {
  const trozo = chars.slice(i, i + 6);
  const ev: number[] = [];
  for (const ch of trozo) ev.push(45, ch.codePointAt(0)!);
  ana.send({ t: "keys", epoch: cd.epoch, n: nAna++, ev });
  await sleep(45 * trozo.length);
}
await ana.waitFor("finished");
check("Ana termina", true);

// Corte brusco: sin `leave`, como una conexión que se cae de verdad.
console.log("  ...cortando el socket de Beto sin avisar");
beto.close();

const fin = await ana.waitFor("roundEnd", 25000);
const primero = fin.results[0]!;
const segundo = fin.results[1]!;

check("la ronda cierra sin esperar al tope de 5 minutos", true);
check("Ana queda 1ª con 25 puntos", primero.rank === 1 && primero.points === 25, `${primero.nickname} ${primero.points}pts`);
check("Beto queda 2º con 0 puntos", segundo.rank === 2 && segundo.points === 0);
check("Beto figura como desconectado", segundo.status === "disconnected", segundo.status);
check("Beto no tiene tiempo de llegada", segundo.finishMs === null, `finishMs=${segundo.finishMs}`);
check("el progreso de Beto se conservó", segundo.charsTyped > 0, `${segundo.charsTyped} caracteres`);

ana.close();
console.log(`\n${fallos === 0 ? "TODO EN VERDE" : `${fallos} FALLO(S)`}\n`);
process.exit(fallos === 0 ? 0 : 1);
