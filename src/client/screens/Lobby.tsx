import { BOT_WPM, type BotLevel, type RoomSettings } from "../../shared/protocol";
import { LIVES_BY_DIFFICULTY, MAX_LIVES, MAX_PLAYERS, MAX_RANKED_PLAYERS, SILK_COLORS } from "../../shared/constants";
import { useEffect, useRef, useState } from "react";
import { RoomAccessPanel } from "../components/AccessPicker";
import { AddFriendButton, InviteFriends } from "../components/Friends";
import { Chat } from "../components/Chat";
import { Credits } from "../components/Credits";
import {
  CheckCircle, ClipboardText, Crown, DeviceMark, Eye, Gear, HorseIcon, Hourglass, PaintBrush, Robot, X,
} from "../components/icons";
import { SaddleNumber, Silks } from "../components/Silks";
import { useWardrobe, Wardrobe } from "../components/Wardrobe";
import { CATEGORY_NAMES } from "../lib/format";
import { copyToClipboard, inviteUrl, watchUrl } from "../lib/links";
import { prefersTint, rememberTint } from "../lib/tint";
import type { RoomModel } from "../state/useRoomConnection";


export function Lobby({ room, onLeave }: { room: RoomModel; onLeave: () => void }) {
  const chatRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const me = room.players.find((p) => p.slot === room.mySlot);
  const isOwner = me?.isOwner ?? false;
  const ready = room.players.filter((p) => p.isReady).length;

  // Se copia el enlace completo, no el código: pegar una URL en un chat es un
  // paso, dictar seis letras son tres.
  async function copiarInvitacion() {
    setCopied(await copyToClipboard(inviteUrl(room.roomCode)));
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="lobby">
      <header className="lobby-head">
        <div>
          <p className="eyebrow">Sala</p>
          <h2 className="room-code">{room.roomCode}</h2>
        </div>
        <button className="btn" onClick={copiarInvitacion}>
          {copied ? <CheckCircle size={15} weight="fill" /> : <ClipboardText size={15} />}
          {copied ? "Copiado" : "Copiar invitación"}
        </button>
        <CopyWatchLink code={room.roomCode} hidden={room.ranked} />
      </header>

      <Participants room={room} />

      {!room.ranked && me && !me.isGuest && <InviteFriends room={room.roomCode} />}
      {!room.ranked && <RoomAccessPanel room={room} isOwner={isOwner} hasAccount={!!me && !me.isGuest} />}
      {!room.ranked && <RoomRules room={room} isOwner={isOwner} />}

      <Chat
        lines={room.chat}
        active
        inputRef={chatRef}
        onSend={(text) => room.send({ t: "chat", text })}
      />

      <div className="lobby-actions">
        {room.ranked ? <p className="muted">Esperando la salida automática…</p> : isOwner ? (
          <button className="btn btn-primary btn-lg" onClick={() => room.send({ t: "start" })}>
            Iniciar carrera
            {ready < room.players.length && (
              <span className="muted"> ({ready}/{room.players.length} listos)</span>
            )}
          </button>
        ) : (
          <button
            className={`btn btn-lg ${me?.isReady ? "btn-ghost" : "btn-primary"}`}
            onClick={() => room.send({ t: "ready", ready: !me?.isReady })}
          >
            {me?.isReady ? "Ya no estoy listo" : "Estoy listo"}
          </button>
        )}
        <button className="btn btn-ghost" onClick={onLeave}>Salir de la sala</button>
      </div>

      <Credits />
    </div>
  );
}

function CopyWatchLink({ code, hidden }: { code: string; hidden: boolean }) {
  const [copied, setCopied] = useState(false);
  if (hidden) return null;
  return (
    <button className="btn btn-ghost" onClick={async () => {
      setCopied(await copyToClipboard(watchUrl(code)));
      setTimeout(() => setCopied(false), 1600);
    }}>
      <Eye size={15} /> {copied ? "Copiado" : "Enlace para mirar"}
    </button>
  );
}

const BOT_LEVELS: [BotLevel, string][] = [
  ["facil", "Tranquilo"], ["normal", "Normal"], ["dificil", "Rápido"], ["leyenda", "Leyenda"],
];

function AddBots({ room }: { room: RoomModel }) {
  const full = room.players.length >= MAX_PLAYERS;
  return (
    <div className="row bots">
      <span className="row-label"><Robot size={15} /> Agregar bot</span>
      {BOT_LEVELS.map(([level, label]) => (
        <button key={level} className="btn btn-sm btn-ghost" disabled={full}
          onClick={() => room.send({ t: "addBot", level })}>
          {label} <small>{BOT_WPM[level]} WPM</small>
        </button>
      ))}
    </div>
  );
}

function RoomRules({ room, isOwner }: { room: RoomModel; isOwner: boolean }) {
  const patch = (settings: Partial<RoomSettings>) => room.send({ t: "settings", settings });
  return (
    <section className="panel">
      <div className="panel-head">
        <h3><Gear size={17} weight="fill" /> Reglas</h3>
        {!isOwner && <span className="muted">las decide el anfitrión</span>}
      </div>

      <div className="settings-grid">
        <label>
          Rondas
          <select value={room.settings.totalRounds} disabled={!isOwner}
                  onChange={(e) => patch({ totalRounds: Number(e.target.value) })}>
            <option value={1}>1</option><option value={3}>3</option><option value={5}>5</option>
          </select>
        </label>

        <label>
          Idioma
          <select value={room.settings.lang} disabled={!isOwner}
                  onChange={(e) => patch({ lang: e.target.value as RoomSettings["lang"] })}>
            <option value="es">Español</option><option value="en">English</option>
          </select>
        </label>

        <label>
          Categoría
          <select value={room.settings.category} disabled={!isOwner}
                  onChange={(e) => patch({ category: e.target.value })}>
            {Object.entries(CATEGORY_NAMES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>

        <label>
          Dificultad
          <select value={room.settings.difficulty} disabled={!isOwner}
                  onChange={(e) => patch({ difficulty: e.target.value as RoomSettings["difficulty"] })}>
            <option value="facil">Fácil</option>
            <option value="normal">Normal</option>
            <option value="dificil">Difícil</option>
          </select>
        </label>

        <label>
          Modo
          <select value={room.settings.mode} disabled={!isOwner}
                  onChange={(e) => patch({ mode: e.target.value as RoomSettings["mode"] })}>
            <option value="normal">Normal</option>
            <option value="sudden_death">Muerte súbita</option>
            <option value="vidas">Por vidas</option>
          </select>
        </label>

        {room.settings.mode === "vidas" && (
          <label>
            Vidas
            <select value={room.settings.lives} disabled={!isOwner}
                    onChange={(e) => patch({ lives: Number(e.target.value) })}>
              <option value={0}>Según dificultad ({LIVES_BY_DIFFICULTY[room.settings.difficulty]})</option>
              {Array.from({ length: MAX_LIVES }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        )}

        <label>
          Límite de tiempo
          <select value={room.settings.timeLimitSeconds} disabled={!isOwner}
                  onChange={(e) => patch({ timeLimitSeconds: Number(e.target.value) })}>
            <option value={0}>Sin límite</option>
            <option value={30}>30 s</option>
            <option value={60}>60 s</option>
            <option value={120}>120 s</option>
          </select>
        </label>

        <label>
          Poderes
          <select value={room.settings.powers ? "si" : "no"} disabled={!isOwner}
                  onChange={(e) => patch({ powers: e.target.value === "si" })}>
            <option value="no">Sin poderes</option>
            <option value="si">Con poderes</option>
          </select>
        </label>
      </div>
    </section>
  );
}

function Dresser({ room }: { room: RoomModel }) {
  return <Wardrobe wardrobe={useWardrobe({ code: room.roomCode, ranked: room.ranked })} className="dresser" />;
}

function Participants({ room }: { room: RoomModel }) {
  const [name, setName] = useState("");
  const [dressing, setDressing] = useState(false);
  const me = room.players.find(p => p.slot === room.mySlot);
  // Al entrar se aplica lo que eligió la última vez.
  const joined = me !== undefined;
  useEffect(() => {
    if (joined && !me.tint && prefersTint()) room.send({ t: "setTint", on: true });
  }, [joined]);
  function tint(on: boolean) {
    rememberTint(on);
    room.send({ t: "setTint", on });
  }
  const othersColors = new Set(room.players.filter(p => p.slot !== room.mySlot).map(p => p.color));
  // Con más gente que colores se comparten.
  const usedColors = SILK_COLORS.every((c) => othersColors.has(c.hex)) ? new Set<string>() : othersColors;
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>Participantes <span className="muted">{room.players.length}/{room.ranked ? MAX_RANKED_PLAYERS : MAX_PLAYERS}</span></h3>
      </div>

      <ul className="player-list">
        {room.players.map((p, i) => (
          <li key={p.slot} className={p.slot === room.mySlot ? "me" : ""}>
            <SaddleNumber number={i + 1} color={p.color} />
            <Silks slot={p.slot} color={p.color} size={24} title={`Colores de ${p.nickname}`} />
            <HorseIcon slot={p.slot} size={24} mount={p.mount} hat={p.hat} tint={p.tint ? p.color : undefined} />
            <span className="player-name">{p.nickname}</span>
            {p.isOwner && <Crown size={14} weight="fill" className="owner-mark" />}
            <DeviceMark device={p.device} />
            {p.isBot && <span className="tag">bot</span>}
            {p.isGuest && !p.isBot && <span className="tag">invitado</span>}
            <span className={`status ${p.isReady ? "ok" : "wait"}`}>
              {p.isReady ? <CheckCircle size={15} weight="fill" /> : <Hourglass size={15} />}
              {p.isReady ? "Listo" : "Esperando"}
            </span>
            {!p.isGuest && !p.isBot && p !== me && me && !me.isGuest && (
              <AddFriendButton room={room.roomCode} ranked={room.ranked} slot={p.slot} nickname={p.nickname} />
            )}
            {me?.isOwner && p !== me && !p.isBot && !room.ranked && (
              <button className="btn btn-sm btn-ghost" aria-label={`Pasarle el mando a ${p.nickname}`} title="Pasarle el mando de la sala"
                onClick={() => {
                  if (confirm(`¿Pasarle el mando de la sala a ${p.nickname}? Decidirá las reglas y cuándo empezar.`)) room.send({ t: "handOver", slot: p.slot });
                }}><Crown size={14} /></button>
            )}
            {me?.isOwner && p !== me && !room.ranked && (
              <button className="btn btn-sm btn-ghost" aria-label={`Sacar a ${p.nickname}`} title="Sacar de la sala"
                onClick={() => {
                  if (p.isBot) room.send({ t: "removeBot", slot: p.slot });
                  else if (confirm(`¿Sacar a ${p.nickname}? No podrá volver a entrar.`)) room.send({ t: "kick", slot: p.slot });
                }}><X size={14} /></button>
            )}
          </li>
        ))}
      </ul>
      {me?.isOwner && !room.ranked && <AddBots room={room} />}

      <div className="row">
        <input
          className="input"
          aria-label="Cambiar apodo"
          placeholder="Cambiar apodo"
          maxLength={15}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="btn btn-ghost"
          disabled={!name.trim()}
          onClick={() => {
            room.send({ t: "setName", name });
            setName("");
          }}
        >
          Renombrar
        </button>
      </div>

      <div className="row colors">
        <span className="row-label"><PaintBrush size={15} /> Tus colores</span>
        {SILK_COLORS.map(({ hex: c, name }) => (
          <button
            key={c}
            aria-label={name} aria-pressed={me?.color === c}
            className={`swatch${me?.color === c ? " on" : ""}`}
            style={{ ["--c" as string]: c }}
            disabled={usedColors.has(c)}
            title={usedColors.has(c) ? "Ya lo tiene otro jinete" : name}
            onClick={() => room.send({ t: "setColor", color: c })}
          >
            <Silks slot={room.mySlot < 0 ? 0 : room.mySlot} color={c} size={26} />
          </button>
        ))}
      </div>

      {me && (
        <div className="row skins">
          <span className="row-label" data-run>
            <HorseIcon slot={me.slot} size={30} mount={me.mount} hat={me.hat} tint={me.tint ? me.color : undefined} run /> Tu personaje
          </span>
          <span className="tint-choice" role="group" aria-label="Color de tu personaje">
            {([[false, "Natural"], [true, "Con mi color"]] as const).map(([on, label]) => (
              <button key={label} className={`btn btn-sm btn-ghost${me.tint === on ? " on" : ""}`}
                aria-pressed={me.tint === on} onClick={() => tint(on)}>{label}</button>
            ))}
          </span>
          {me.isGuest ? <span className="muted">Con una cuenta ganas monturas y sombreros.</span> : (
            <button className="btn btn-sm btn-ghost" aria-expanded={dressing} onClick={() => setDressing(!dressing)}>
              {dressing ? "Cerrar" : "Cambiar personaje y gorro"}
            </button>
          )}
        </div>
      )}
      {me && !me.isGuest && dressing && <Dresser room={room} />}
    </section>
  );
}
