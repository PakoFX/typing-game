import { copyToClipboard } from "./links";

/** Abre el menú de compartir del sistema; si no hay, copia. Devuelve qué decirle a la persona. */
export async function share(text: string, url: string): Promise<string> {
  if (navigator.share) {
    try {
      await navigator.share({ text, url });
      return "Compartido";
    } catch (err) {
      if ((err as Error).name === "AbortError") return ""; // cerró el menú
    }
  }
  return (await copyToClipboard(`${text}\n${url}`)) ? "Copiado" : "No se pudo copiar";
}
