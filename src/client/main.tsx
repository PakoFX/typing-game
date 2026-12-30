import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AUTHOR_URL, MUSIC_CREDIT, THANKS_URL } from "./components/Credits";

console.log(
  `%cTypeRacer Caballos`,
  "font-size:16px;font-weight:bold;color:#e63946",
);
console.log(`Creado por @Pako_FX — ${AUTHOR_URL}`);
console.log(`Agradecimiento especial a WanderTheWeeb — ${THANKS_URL}`);
console.log(`Música: ${MUSIC_CREDIT}`);

// Un enlace del correo pegado en una pestaña ya abierta solo cambia el fragmento.
addEventListener("hashchange", () => location.reload());

// Aparte y sin bloquear: mientras llegan (o si no llegan) se usan las letras del sistema.
const fonts = document.createElement("link");
fonts.rel = "stylesheet";
fonts.href = "https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@500;700;900&family=Instrument+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700&display=swap";
document.head.appendChild(fonts);

const root = document.getElementById("root");
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
