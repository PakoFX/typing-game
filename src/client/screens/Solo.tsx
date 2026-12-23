import { useState } from "react";
import { charsOf } from "../../shared/typing-rules";
import { Credits } from "../components/Credits";
import { Phrase } from "../components/Phrase";
import { ShareGhost } from "../components/ShareGhost";
import { Retry } from "../components/Retry";
import { Flag, HorseIcon, Hourglass } from "../components/icons";
import { horsePosition, useGhostPlayback } from "../state/useGhostPlayback";
import { useSoloPhrase, type SoloSource } from "../state/useSoloPhrase";
import { useSoloSession } from "../state/useSoloSession";

const DIFICULTADES = [
  ["facil", "Fácil"],
  ["normal", "Normal"],
  ["dificil", "Difícil"],
] as const;

export function Solo({ initial, onBack }: { initial?: SoloSource; onBack: () => void }) {
  const [source, setSource] = useState<SoloSource>(initial ?? { mode: "random", difficulty: "normal" });
  const [version, setVersion] = useState(0);
  return (
    <SoloRun key={version} source={source} onBack={onBack}
      reload={(next = source) => {
        setSource(next);
        setVersion(v => v + 1);
      }} />
  );
}

function challengeResult(username: string, difference: number) {
  const ms = Math.round(Math.abs(difference));
  if (!ms) return `Empataste con ${username}.`;
  const margin = ms < 1000 ? `${ms} ms` : `${ms / 1000} s`;
  return difference > 0 ? `¡Le ganaste a ${username} por ${margin}!` : `${username} te ganó por ${margin}.`;
}

interface RunProps {
  source: SoloSource;
  reload: (source?: SoloSource) => void;
  onBack: () => void;
}

function SoloRun({ source, reload, onBack }: RunProps) {
  const { data, error, retry } = useSoloPhrase(source);
  const { input, begin, start, durationMs, typing, result, failure } = useSoloSession(data?.phrase);
  const shareId = result?.ghostId ?? data?.personalId;
  const saving = !!typing?.done && !failure && !result;
  const running = start !== null;
  const ghost = data?.ghost;

  return (
    <div className="solo">
      <div className="card-title"><h2>Contrarreloj</h2></div>

      <section className="panel">
        <SoloHeader source={source} reload={reload} disabled={running || saving} />

        <SoloTrack data={data} typing={typing} start={start} />
      </section>

      <section className="typing-area">
        {error ? <Retry error={error} retry={retry} /> : data ? (
          <Phrase text={data.phrase.text} index={typing?.index ?? -1}
            onFocusInput={() => { if (running) input.current?.focus(); }} />
        ) : <p role="status">Cargando…</p>}
        <input ref={input} className="hidden-input" autoComplete="off" autoCorrect="off"
               autoCapitalize="off" spellCheck={false} tabIndex={-1} aria-describedby="phrase"
               aria-label="Escribe la frase" />
        <span className="sr-only" role="status">Errores {typing?.errors ?? 0}</span>
      </section>

      {durationMs !== undefined && data?.username && ghost && (
        <p className="center points" role="status">{challengeResult(data.username, ghost.durationMs - durationMs)}</p>
      )}
      {failure && <Retry {...failure} />}
      {saving && <p role="status">Guardando…</p>}
      {result && (
        <section className="panel">
          <div className="stat-grid">
            <div className="stat"><div className="stat-value hot">{result.wpm}</div><div className="stat-label">WPM</div></div>
            <div className="stat"><div className="stat-value">{Math.round(result.accuracy * 100)}%</div><div className="stat-label">Precisión</div></div>
            <div className="stat">
              <div className="stat-value">{result.ghostId ? "SÍ" : "NO"}</div>
              <div className="stat-label">Nuevo récord</div>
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
        {typing?.done && source.mode === "challenge" && (
          <button className="btn btn-primary" disabled={saving} onClick={() => reload()}>Reintentar reto</button>
        )}
        {typing && source.mode === "practice" && (
          <button className="btn btn-primary" disabled={saving}
            onClick={() => reload({ mode: "practice", exclude: data?.phrase.id })}>
            Otra de práctica
          </button>
        )}
        {(typing || error) && (
          <button className="btn btn-ghost btn-lg" disabled={saving}
            onClick={() => reload(source.mode === "random" ? source : { mode: "random", difficulty: "normal" })}>
            {source.mode === "random" ? "Otra frase" : "Frase aleatoria"}
          </button>
        )}
        {shareId && !running && !saving && <ShareGhost key={shareId} id={shareId} />}
        <button className="btn btn-ghost" onClick={onBack}>Volver</button>
      </div>

      <Credits />
    </div>
  );
}

function SoloHeader({ source, reload, disabled }: Pick<RunProps, "source" | "reload"> & { disabled: boolean }) {
  const title = { challenge: "Reto fantasma", practice: "Práctica", random: "Tu récord" };
  return (
    <div className="panel-head">
      <h3>{title[source.mode]}</h3>
      {source.mode === "random" && (
        <div className="row" style={{ marginTop: 0 }}>
          {DIFICULTADES.map(([v, label]) => (
            <button
              key={v}
              className={`btn btn-sm${source.difficulty === v ? " btn-primary" : " btn-ghost"}`}
              aria-pressed={source.difficulty === v}
              disabled={disabled}
              onClick={() => reload({ mode: "random", difficulty: v })}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SoloTrack({ data, typing, start }: {
  data: ReturnType<typeof useSoloPhrase>["data"];
  typing: ReturnType<typeof useSoloSession>["typing"];
  start: number | null;
}) {
  const ghost = data?.ghost;
  const length = charsOf(data?.phrase.text ?? "").length;
  const ghostRef = useGhostPlayback(start, data?.times ?? null, length);
  return (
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
          <span className="lane-name">
            {ghost ? `${data?.username ?? "Tu récord"} · ${Math.round(ghost.wpm)} WPM` : "Sin récord todavía"}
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
  );
}
