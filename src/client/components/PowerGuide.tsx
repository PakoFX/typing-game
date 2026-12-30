import { MUD_MS, STORM_MS, MAX_POINTS, POWER_COST } from "../../shared/protocol";
import { Drop, Shield, Storm } from "./icons";

const seconds = (ms: number) => (ms / 1000).toLocaleString("es-MX");

/** Qué hace cada poder, mientras se espera la primera salida. */
export function PowerGuide() {
  return (
    <section className="power-guide" aria-labelledby="power-guide-title">
      <h2 id="power-guide-title">Poderes</h2>
      <p>Cada palabra sin error te da un punto. Junta hasta {MAX_POINTS} y elige en qué gastarlos.</p>
      <div className="power-cards">
        <article className="power-card power-card-mud">
          <Drop size={40} weight="fill" />
          <h3>Lodo</h3>
          <p className="power-price">{POWER_COST.mud} puntos</p>
          <p>Frena {seconds(MUD_MS)} segundos al rival que va justo delante. Si vas primero, al que te sigue.</p>
          <p className="power-how"><kbd>Enter</kbd><span>Toca «Lodo»</span></p>
        </article>
        <article className="power-card power-card-shield">
          <Shield size={40} weight="fill" />
          <h3>Escudo</h3>
          <p className="power-price">{POWER_COST.shield} puntos</p>
          <p>Te protege del siguiente lodo que te echen. Se gasta al detenerlo.</p>
          <p className="power-how"><kbd>Mayús+Enter</kbd><span>Toca «Escudo»</span></p>
        </article>
        <article className="power-card power-card-mud">
          <Storm size={40} weight="fill" />
          <h3>Lodo a todos</h3>
          <p className="power-price">{POWER_COST.storm} puntos</p>
          <p>Frena {seconds(STORM_MS)} segundos a todos tus rivales.</p>
          <p className="power-how"><kbd>Ctrl+Enter</kbd><span>Toca «Lodo a todos»</span></p>
        </article>
      </div>
    </section>
  );
}
