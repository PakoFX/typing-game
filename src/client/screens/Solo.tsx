import { useState } from "react";
import { charsOf } from "../../shared/typing-rules";
import { Credits } from "../components/Credits";
import { Phrase } from "../components/Phrase";
import { Retry } from "../components/Retry";
import { Flag, HorseIcon, Hourglass } from "../components/icons";
import { horsePosition, useGhostPlayback } from "../state/useGhostPlayback";
import { useSoloPhrase } from "../state/useSoloPhrase";
import { useSoloSession } from "../state/useSoloSession";

const DIFICULTADES = [
  ["facil", "Fácil"],
  ["normal", "Normal"],
  ["dificil", "Difícil"],
] as const;

export function Solo({ onBack }: { onBack: () => void }) {
  const [difficulty, setDifficulty] = useState("normal");
  const [version, setVersion] = useState(0);
  return (
    <SoloRun key={version} difficulty={difficulty} onBack={onBack}
      reload={(next = difficulty) => {
        setDifficulty(next);
        setVersion(v => v + 1);
      }} />
  );
}

function SoloRun({ difficulty, reload, onBack }: {
  difficulty: string;
  reload: (difficulty?: string) => void;
  onBack: () => void;
}) {
  const { data, error } = useSoloPhrase(difficulty);
  const { input, begin, start, typing, result, failure } = useSoloSession(data?.phrase);
  const running = start !== null;
  const ghost = data?.ghost;
  const length = charsOf(data?.phrase.text ?? "").length;
  const ghostRef = useGhostPlayback(start, data?.times ?? null, length);

  return (
    <div className="solo">
      <div className="card-title"><h2>Contrarreloj</h2></div>

      <section className="panel">
        <div className="panel-head">
          <h3>Tu récord</h3>
          <div className="row" style={{ marginTop: 0 }}>
            {DIFICULTADES.map(([v, label]) => (
              <button
                key={v}
                className={`btn btn-sm${difficulty === v ? " btn-primary" : " btn-ghost"}`}
                disabled={running}
                onClick={() => reload(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="track-list">
          <div className="lane lane-mine">
            <div className="lane-head"><span className="lane-name">Tú</span></div>
            <div className="lane-strip">
              <div className="lane-finish" aria-hidden="true" />
              <div className="lane-horse" style={{ left: horsePosition((typing?.index ?? 0) / (length || 1)) }}>
                {typing?.done ? <Flag size={26} weight="fill" color="#ffb43c" />
                              : <HorseIcon slot={0} size={28} />}
              </div>
            </div>
          </div>

          <div className="lane">
            <div className="lane-head">
              <span className="lane-name" style={{ color: "#8f93a3" }}>
                {ghost ? `Tu récord · ${Math.round(ghost.wpm)} WPM` : "Sin récord todavía"}
              </span>
            </div>
            <div className="lane-strip">
              <div className="lane-finish" aria-hidden="true" />
              <div className="lane-horse lane-ghost" ref={ghostRef} style={{ opacity: ghost ? 0.45 : 0.12 }}>
                <HorseIcon slot={1} size={28} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="typing-area">
        {error ? <Retry error={error} retry={() => reload()} /> : data ? (
          <Phrase text={data.phrase.text} index={typing?.index ?? -1}
            onFocusInput={() => { if (running) input.current?.focus(); }} />
        ) : <p role="status">Cargando…</p>}
        <input ref={input} className="hidden-input" autoComplete="off" autoCorrect="off"
               autoCapitalize="off" spellCheck={false} tabIndex={-1} aria-describedby="phrase"
               aria-label="Escribe la frase" />
        <span className="sr-only" role="status">Errores {typing?.errors ?? 0}</span>
      </section>

      {failure && <Retry {...failure} />}
      {typing?.done && !failure && !result && <p role="status">Guardando…</p>}
      {result && (
        <section className="panel">
          <div className="stat-grid">
            <div className="stat"><div className="stat-value hot">{result.wpm}</div><div className="stat-label">WPM</div></div>
            <div className="stat"><div className="stat-value">{Math.round(result.accuracy * 100)}%</div><div className="stat-label">Precisión</div></div>
            <div className="stat">
              <div className="stat-value">{result.ghostSaved ? "SÍ" : "NO"}</div>
              <div className="stat-label">{result.ghostSaved ? "Nuevo récord" : "Sin récord"}</div>
            </div>
          </div>
        </section>
      )}

      <div className="lobby-actions">
        {!typing && (
          <button className="btn btn-primary btn-lg" onClick={begin} disabled={!data}>
            <Hourglass size={16} weight="fill" /> Empezar
          </button>
        )}
        {typing && (
          <button className="btn btn-ghost btn-lg" onClick={() => reload()}>Otra frase</button>
        )}
        <button className="btn btn-ghost" onClick={onBack}>Volver</button>
      </div>

      <Credits />
    </div>
  );
}
