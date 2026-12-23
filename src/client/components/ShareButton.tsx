import { useEffect, useRef, useState } from "react";
import { share } from "../lib/share";
import { ShareNetwork } from "./icons";

export function ShareButton({ text, url, label }: { text: string; url: string; label: string }) {
  const [done, setDone] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function onClick() {
    setDone(await share(text, url));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(""), 1800);
  }

  return (
    <button className="btn btn-lg" onClick={onClick}>
      <ShareNetwork size={16} weight="fill" /> {done || label}
      <span className="sr-only" aria-live="polite">{done}</span>
    </button>
  );
}
