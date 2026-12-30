import { MUD_MS, STREAK_FOR_POWER } from "../../shared/protocol";
import { Drop, Shield } from "./icons";

/** Qué hace cada poder, mientras se espera la primera salida. */
export function PowerGuide() {
  return (
    <section className="power-guide" aria-labelledby="power-guide-title">
      <h2 id="power-guide-title">Poderes</h2>
      <p>Encadena {STREAK_FOR_POWER} palabras sin error y ganas uno. Tú eliges en cuál gastarlo.</p>
      <div className="power-cards">
        <article className="power-card power-card-mud">
          <Drop size={40} weight="fill" />
          <h3>Lodo</h3>
          <p>Frena {(MUD_MS / 1000).toLocaleString("es-MX")} segundos al rival que va justo delante. Si vas primero, al que te sigue.</p>
          <p className="power-how"><kbd>Enter</kbd><span>Toca «Lodo»</span></p>
        </article>
        <article className="power-card power-card-shield">
          <Shield size={40} weight="fill" />
          <h3>Escudo</h3>
          <p>Te protege del siguiente lodo que te echen. Se gasta al detenerlo.</p>
          <p className="power-how"><kbd>Mayús+Enter</kbd><span>Toca «Escudo»</span></p>
        </article>
      </div>
    </section>
  );
}
