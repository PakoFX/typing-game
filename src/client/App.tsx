import { useCallback, useEffect, useState } from "react";
import { Watermark } from "./components/Credits";
import { InviteBanner } from "./components/InviteBanner";
import { SoundBar } from "./components/SoundBar";
import { RoomSession } from "./RoomSession";
import { Profile } from "./screens/Profile";
import { Boards } from "./screens/Boards";
import { Home } from "./screens/Home";
import { Ranked } from "./screens/Ranked";
import { clearGhostParam, readEntryParams } from "./lib/links";
import type { SoloSource } from "./state/useSoloPhrase";
import { takeAccountLink } from "./lib/account-link";
import { AccountReturn } from "./screens/AccountReturn";
import { Daily } from "./screens/Daily";
import { Stable } from "./screens/Stable";
import { Solo } from "./screens/Solo";
import type { RoomEntry } from "./engine/RaceSocket";

/** Se lee una vez, antes que los demás parámetros: puede devolver la invitación a la URL. */
const initialLink = takeAccountLink();

export type View = "home" | "boards" | "profile" | "solo" | "ranked" | "daily" | "stable";

export function App() {
  const [view, setView] = useState<View | SoloSource>(() => {
    const { ghostId } = readEntryParams();
    return ghostId ? { mode: "challenge", ghostId } : "home";
  });
  useEffect(clearGhostParam, []);
  const [entry, setEntry] = useState<RoomEntry | null>(null);
  const [link, setLink] = useState(initialLink);
  const home = useCallback(() => setView("home"), []);

  const screen = link ? <AccountReturn link={link} onDone={() => setLink(null)} /> : entry ? (
    <RoomSession key={entry.roomCode} entry={entry} onExit={() => {
      setEntry(null);
      home();
    }} />
  ) :
    view === "boards" ? <Boards onBack={home} /> :
    view === "profile" ? <Profile onBack={home} onPractice={phrase => setView({ mode: "practice", phrase })} /> :
    typeof view === "object" ? <Solo initial={view} onBack={view.mode === "practice" ? () => setView("profile") : home} /> :
    view === "stable" ? <Stable onBack={home} /> :
    view === "daily" ? (
      <Daily onBack={home}
        onStart={(roomCode) => setEntry({ roomCode, name: "", create: true, daily: true })} />
    ) :
    view === "solo" ? <Solo onBack={home} /> :
    view === "ranked" ? (
      <Ranked
        onBack={home}
        onMatched={(roomCode) => setEntry({ roomCode, name: "", create: false, ranked: true })}
      />
    ) : (
      <Home
        onEnter={setEntry}
        onNavigate={setView}
      />
    );

  return <main className="app">{screen}<InviteBanner inRoom={entry !== null} onEnter={setEntry} /><SoundBar /><Watermark /></main>;
}
