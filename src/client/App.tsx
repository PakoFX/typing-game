import { useCallback, useState } from "react";
import { Watermark } from "./components/Credits";
import { SoundBar } from "./components/SoundBar";
import { RoomSession } from "./RoomSession";
import { Profile } from "./screens/Profile";
import { Boards } from "./screens/Boards";
import { Home } from "./screens/Home";
import { Ranked } from "./screens/Ranked";
import { Solo } from "./screens/Solo";
import type { RoomEntry } from "./engine/RaceSocket";

export type View = "home" | "boards" | "profile" | "solo" | "ranked";

export function App() {
  const [view, setView] = useState<View>("home");
  const [entry, setEntry] = useState<RoomEntry | null>(null);
  const home = useCallback(() => setView("home"), []);

  const screen = entry ? (
    <RoomSession key={entry.roomCode} entry={entry} onExit={() => {
      setEntry(null);
      home();
    }} />
  ) :
    view === "boards" ? <Boards onBack={home} /> :
    view === "profile" ? <Profile onBack={home} /> :
    view === "solo" ? <Solo onBack={home} /> :
    view === "ranked" ? (
      <Ranked
        onBack={home}
        onMatched={(roomCode) => setEntry({ roomCode, name: "", create: false, ranked: true })}
      />
    ) : (
      <Home
        onEnter={(roomCode, name, create) => setEntry({ roomCode, name, create })}
        onNavigate={setView}
      />
    );

  return <main className="app">{screen}<SoundBar /><Watermark /></main>;
}
