import { useState } from "react";
import useSWR from "swr";
import { NO_HAT, isUnlocked, shelfOf, type StableItem, type StableStat, type StableStats } from "../../shared/stable";
import { fetcher, post } from "../lib/api";
import { stableImage } from "../lib/hats";
import { Retry } from "./Retry";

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

/** Lo que llevas puesto. Con `room`, la sala donde estás también se entera. */
export function useWardrobe(room?: { code: string; ranked: boolean }) {
  const { data, error, mutate } = useSWR<StableData>("/api/stable", fetcher<StableData>);
  const [failure, setFailure] = useState<Error>();

  async function wear(item: StableItem) {
    setFailure(undefined);
    try {
      const saved = await post<{ mount: string; hat: string }>("/api/stable", {
        [item.kind]: item.id, room: room?.code, ranked: room?.ranked,
      });
      await mutate((old) => old && { ...old, ...saved }, { revalidate: false });
    } catch (err) {
      setFailure(err as Error);
    }
  }

  return { data, error, failure, wear, retry: () => void mutate() };
}

export function Wardrobe({ wardrobe, className }: {
  wardrobe: ReturnType<typeof useWardrobe>; className?: string;
}) {
  const { data, error, failure, wear, retry } = wardrobe;
  if (error) return <Retry error={error} retry={retry} />;
  if (!data) return <p role="status">Cargando…</p>;
  return (
    <>
      <Shelf title="Monturas" kind="mount" data={data} onWear={wear} className={className} />
      <Shelf title="Sombreros" kind="hat" data={data} onWear={wear} className={className} />
      {failure && <p className="error" role="alert">{failure.message}</p>}
    </>
  );
}

function Shelf({ title, kind, data, onWear, className }: {
  title: string; kind: StableItem["kind"]; data: StableData; onWear: (item: StableItem) => void; className?: string;
}) {
  const items = shelfOf(kind, data.stats);
  const won = items.filter((item) => isUnlocked(item, data.stats)).length;
  return (
    <section className={className}>
      <div className="panel-head"><h3>{title} <span className="muted">{won}/{items.length}</span></h3></div>
      <div className="shelf">
        {items.map((item) => {
          const open = isUnlocked(item, data.stats);
          return (
            <button key={item.id} className={`shelf-item${data[kind] === item.id ? " on" : ""}`}
              disabled={!open} aria-pressed={data[kind] === item.id} onClick={() => onWear(item)}>
              <span className="shelf-emoji" aria-hidden="true">
                {item.id === NO_HAT ? "—" : <img src={stableImage(item.id)} alt="" loading="lazy" />}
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
