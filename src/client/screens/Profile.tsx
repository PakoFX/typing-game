import { useState } from "react";
import useSWR from "swr";
import type { Device } from "../../shared/protocol";
import { DEVICE_NAMES } from "../lib/device";
import { AccountSettings } from "../components/AccountSettings";
import { PracticePanel } from "../components/PracticePanel";
import type { SoloPhrase } from "../state/useSoloPhrase";
import { Retry } from "../components/Retry";
import { Credits } from "../components/Credits";
import { RankBadge, Trophy } from "../components/icons";
import { fetcher } from "../lib/api";

interface Figures {
  races: number; wins: number; podiums: number;
  best_wpm: number; sum_wpm: number; sum_accuracy: number;
}

interface ProfileData {
  user: { id: string; username: string };
  stats: Figures | null;
  devices: ({ device: Device } & Figures)[];
  elo: { rating: number; peak_rating: number; matches_played: number; placements_left: number } | null;
  history: {
    id: string; mode: string; started_at: number; final_rank: number;
    total_points: number; avg_wpm: number; elo_delta: number | null; player_count: number;
  }[];
}

function Stat({ value, label, hot }: { value: string | number; label: string; hot?: boolean }) {
  return (
    <div className="stat">
      <div className={`stat-value${hot ? " hot" : ""}`}>{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function Profile({ onBack, onPractice }: {
  onBack: () => void;
  onPractice: (phrase: SoloPhrase) => void;
}) {
  const { data, isLoading, error, mutate } = useSWR<ProfileData>("/api/profile", fetcher);

  return (
    <div className="profile">
      {error ? <Retry error={error} retry={() => void mutate()} /> :
        isLoading ? <p role="status">Cargando…</p> :
        data?.user ? (
          <>
            <ProfileDetails data={data} onPractice={onPractice} />
            <AccountSettings onDeleted={onBack} />
          </>
        ) :
        <p className="muted center">Inicia sesión para ver tu perfil.</p>}
      <div className="results-actions">
        <button className="btn btn-ghost btn-lg" onClick={onBack}>Volver</button>
      </div>
      <Credits />
    </div>
  );
}

function ProfileDetails({ data, onPractice }: { data: ProfileData; onPractice: (phrase: SoloPhrase) => void }) {
  return (
    <>
      <div className="card-title"><h2>{data.user.username}</h2></div>

      <Totals data={data} />

      <PracticePanel onPractice={onPractice} />

      {data.elo && (
        <section className="panel">
          <div className="panel-head"><h3><Trophy size={15} weight="fill" /> Ranked</h3></div>
          <div className="stat-grid">
            <Stat
              value={data.elo.placements_left > 0 ? "—" : data.elo.rating}
              label={data.elo.placements_left > 0
                ? `Colocación ${10 - data.elo.placements_left}/10`
                : "Rating"}
              hot
            />
            <Stat value={data.elo.peak_rating} label="Pico" />
            <Stat value={data.elo.matches_played} label="Partidas" />
          </div>
        </section>
      )}

      <History history={data.history} />
    </>
  );
}

const SCOPES = [["all", "Todo"], ["phone", DEVICE_NAMES.phone], ["pc", DEVICE_NAMES.pc]] as const;

/** Las cifras de siempre, o solo las de un dispositivo. */
function Totals({ data }: { data: ProfileData }) {
  const [scope, setScope] = useState<(typeof SCOPES)[number][0]>("all");
  const s = scope === "all" ? data.stats : data.devices.find((d) => d.device === scope);
  // La media es sum/races, no un recálculo por escaneo de round_results.
  const avgWpm = s && s.races > 0 ? Math.round(s.sum_wpm / s.races) : 0;
  const avgAcc = s && s.races > 0 ? Math.round((s.sum_accuracy / s.races) * 100) : 0;
  return (
    <section className="panel">
      <div className="tabs" role="group" aria-label="Estadísticas por dispositivo">
        {SCOPES.map(([id, label]) => (
          <button key={id} className={`tab${scope === id ? " on" : ""}`} aria-pressed={scope === id}
            onClick={() => setScope(id)}>{label}</button>
        ))}
      </div>
      <div className="stat-grid">
        <Stat value={Math.round(s?.best_wpm ?? 0)} label="Mejor WPM" hot />
        <Stat value={avgWpm} label="WPM medio" />
        <Stat value={`${avgAcc}%`} label="Precisión" />
        <Stat value={s?.races ?? 0} label="Carreras" />
        <Stat value={s?.wins ?? 0} label="Victorias" />
        <Stat value={s?.podiums ?? 0} label="Podios" />
      </div>
      {scope !== "all" && (
        <p className="muted">Se cuenta por separado desde el 30 de diciembre de 2026. Lo anterior está en «Todo».</p>
      )}
    </section>
  );
}

const HISTORY_STEP = 5;

export function History({ history }: { history: ProfileData["history"] }) {
  const [shown, setShown] = useState(HISTORY_STEP);
  return (
    <section className="panel">
      <div className="panel-head"><h3>Historial</h3></div>
      {history.length === 0 ? (
        <p className="muted">Todavía no has jugado ninguna partida multijugador.</p>
      ) : (
        <div className="table-scroll">
          <table className="results-table">
            <thead>
              <tr><th>Fecha</th><th>Modo</th><th>Pos.</th><th>Jugadores</th><th>WPM</th><th>Puntos</th><th>Elo</th></tr>
            </thead>
            <tbody>
              {history.slice(0, shown).map((m) => (
                <tr key={m.id}>
                  <td data-label="Fecha" className="muted">{new Date(m.started_at).toLocaleDateString("es")}</td>
                  <td data-label="Modo">{m.mode}</td>
                  <td data-label="Pos."><div className="pos-cell"><RankBadge rank={m.final_rank} /></div></td>
                  <td data-label="Jugadores">{m.player_count}</td>
                  <td data-label="WPM">{Math.round(m.avg_wpm)}</td>
                  <td data-label="Puntos" className="points">{m.total_points}</td>
                  <td data-label="Elo" className={m.elo_delta === null ? "muted" : m.elo_delta >= 0 ? "points" : "errors"}>
                    {m.elo_delta === null ? "—" : m.elo_delta >= 0 ? `+${m.elo_delta}` : m.elo_delta}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {history.length > shown && (
        <button className="btn btn-ghost show-more" onClick={() => setShown(shown + HISTORY_STEP)}>Ver más</button>
      )}
    </section>
  );
}
