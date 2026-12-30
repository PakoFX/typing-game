import { useState } from "react";
import useSWR from "swr";
import { NO_HAT, STABLE, isUnlocked, type StableItem, type StableStat, type StableStats } from "../../shared/stable";
import { Credits } from "../components/Credits";
import { HorseIcon } from "../components/icons";
import { Retry } from "../components/Retry";
import { fetcher, post } from "../lib/api";
import { stableImage } from "../lib/hats";

interface StableData {
  mount: string;
  hat: string;
  stats: StableStats;
}

const NEEDS: Record<StableStat, (n: number) => string> = {
  races: (n) => `${n} carreras`,
  wins: (n) => `${n} victorias`,
  podiums: (n) => `${n} podios`,
  best_wpm: (n) => `${n} WPM en sala`,
};

export function Stable({ onBack }: { onBack: () => void }) {
  const { data, error, mutate } = useSWR<StableData>("/api/stable", fetcher<StableData>);
  const [failure, setFailure] = useState<Error>();

  async function wear(item: StableItem) {
    setFailure(undefined);
    try {
      const saved = await post<{ mount: string; hat: string }>("/api/stable", { [item.kind]: item.id });
      await mutate((old) => old && { ...old, ...saved }, { revalidate: false });
    } catch (err) {
      setFailure(err as Error);
    }
  }

  return (
    <div className="stable">
      <div className="card-title"><h2>Establo</h2></div>
      {error ? <Retry error={error} retry={() => void mutate()} /> : !data ? <p role="status">Cargando…</p> : (
        <>
          <section className="panel stable-preview">
            <HorseIcon size={72} mount={data.mount} hat={data.hat} />
            <p className="muted">Así te ven en la pista. Es solo adorno: no da ventaja.</p>
          </section>
          <Shelf title="Monturas" kind="mount" data={data} onWear={wear} />
          <Shelf title="Sombreros" kind="hat" data={data} onWear={wear} />
        </>
      )}
      {failure && <p className="error" role="alert">{failure.message}</p>}
      <div className="results-actions">
        <button className="btn btn-ghost btn-lg" onClick={onBack}>Volver</button>
      </div>
      <Credits />
    </div>
  );
}

function Shelf({ title, kind, data, onWear }: {
  title: string; kind: StableItem["kind"]; data: StableData; onWear: (item: StableItem) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-head"><h3>{title}</h3></div>
      <div className="shelf">
        {STABLE.filter((item) => item.kind === kind).map((item) => {
          const open = isUnlocked(item, data.stats);
          return (
            <button key={item.id} className={`shelf-item${data[kind] === item.id ? " on" : ""}`}
              disabled={!open} aria-pressed={data[kind] === item.id} onClick={() => onWear(item)}>
              <span className="shelf-emoji" aria-hidden="true">
                {item.id === NO_HAT ? "—" : <img src={stableImage(item.id)} alt="" />}
              </span>
              <span>{item.name}</span>
              {!open && item.need && (
                <small>
                  {Math.floor(data.stats[item.need.stat] ?? 0)} de {NEEDS[item.need.stat](item.need.value)}
                </small>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
