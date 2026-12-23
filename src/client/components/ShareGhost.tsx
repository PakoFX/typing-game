import { useState } from "react";
import { copyToClipboard, ghostUrl } from "../lib/links";

export function ShareGhost({ id }: { id: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    const url = ghostUrl(id);
    setMessage("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "Reta a mi fantasma", url });
        setMessage("Reto compartido.");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    setMessage(await copyToClipboard(url) ? "Enlace copiado." : `Copia este enlace para compartirlo. ${url}`);
  }
  return (
    <>
      <button className="btn btn-ghost" onClick={share}>Retar a alguien</button>
      <span className="center" role="status">{message}</span>
    </>
  );
}
