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

  /**
   * Saca el vencido más antiguo. De uno en uno a propósito: procesar uno puede
   * cancelar los demás, y una lista sacada de golpe cerraría la ronda siguiente
   * con el tope de la anterior.
   */
  async takeNext(now: number): Promise<TimerKind | undefined> {
    const [next] = (Object.entries(this.due) as [TimerKind, number][])
      .filter(([, at]) => at <= now)
      .sort((a, b) => a[1] - b[1]);
    if (next) await this.clear(next[0]);
    return next?.[0];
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
