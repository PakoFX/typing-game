export type TimerKind =
  | "gun"          // se abre la salida
  | "timeLimit"    // límite elegido por la sala
  | "hardCap"      // tope de toda ronda
  | "finishGrace"  // margen tras el primero en llegar
  | "grace"        // vence la espera a un desconectado
  | "autoStart"    // ranked: el servidor inicia la ronda
  | "persist"      // reintento de escritura a D1
  | "idle";        // sala abandonada

const KEY = "alarms";

/**
 * Un Durable Object tiene UNA sola alarma. Aquí se guarda un vencimiento por
 * tipo y se arma siempre el más próximo. Nada de setInterval: muere en la
 * primera evicción.
 */
export class RoomTimers {
  private due: Partial<Record<TimerKind, number>> = {};

  constructor(private storage: DurableObjectStorage) {}

  async load() {
    this.due = (await this.storage.get<Partial<Record<TimerKind, number>>>(KEY)) ?? {};
  }

  async set(kind: TimerKind, at: number) {
    this.due[kind] = at;
    await this.commit();
  }

  async clear(...kinds: TimerKind[]) {
    for (const kind of kinds) delete this.due[kind];
    await this.commit();
  }

  /** Saca los vencidos, en orden, y deja armado el siguiente. */
  async takeDue(now: number): Promise<TimerKind[]> {
    const ready = (Object.entries(this.due) as [TimerKind, number][])
      .filter(([, at]) => at <= now)
      .sort((a, b) => a[1] - b[1])
      .map(([kind]) => kind);
    await this.clear(...ready);
    return ready;
  }

  /** Olvida todo en memoria, tras borrar el almacenamiento. */
  reset() {
    this.due = {};
  }

  private async commit() {
    const times = Object.values(this.due);
    await this.storage.put(KEY, this.due);
    if (times.length > 0) await this.storage.setAlarm(Math.min(...times));
    else await this.storage.deleteAlarm();
  }
}
