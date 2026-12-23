import type { EmailContent } from "./email-messages";

/**
 * El programa de carreras, en versión correo. Tablas y estilos en línea porque
 * Outlook y Gmail descartan casi todo lo demás; sin imágenes de fondo ni
 * fuentes que hagan falta para que se lea bien.
 */

const NIGHT = "#0a1710";
const TURF = "#102217";
const LINE = "#1e4029";
const RAIL = "#f4f1e8";
const CHALK = "#a9b8ad";
const SODIUM = "#ffb43c";
const CLARET = "#c21f3a";
const DISPLAY = "'Big Shoulders Display','Arial Narrow',Impact,Arial,sans-serif";
const BODY = "'Instrument Sans',-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

/** El poste de llegada, acostado: es lo que separa la cabecera del mensaje. */
const FINISH = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${
  Array.from({ length: 16 }, (_, i) => `<td height="8" bgcolor="${i % 2 ? RAIL : CLARET}" style="height:8px;line-height:8px;font-size:0;background:${i % 2 ? RAIL : CLARET}">&nbsp;</td>`).join("")
}</tr></table>`;

export function renderEmail(origin: string, content: EmailContent): { html: string; text: string } {
  return { html: html(origin, content), text: text(origin, content) };
}

function text(origin: string, { title, lines, facts, action, places, note }: EmailContent): string {
  return [
    title.toUpperCase(),
    ...lines,
    facts.map(([label, value]) => `${label}: ${value}`).join("\n"),
    `${action.label}: ${action.url}`,
    places?.map((p) => `${p.name}: ${p.text}`).join("\n"),
    note,
    `Caballos · ${origin}`,
  ].filter(Boolean).join("\n\n");
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function html(origin: string, { preview, title, lines, facts, action, places, note }: EmailContent): string {
  const link = `color:${SODIUM};text-decoration:underline`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(title)}</title>
<style>
@import url("https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@900&family=Instrument+Sans:wght@400;600&display=swap");
@media (max-width:480px) { .pad { padding-left:22px !important; padding-right:22px !important } .title { font-size:34px !important } }
</style>
</head>
<body style="margin:0;padding:0;background:${NIGHT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${NIGHT}" style="background:${NIGHT}">
<tr><td align="center" style="padding:28px 12px">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${TURF}" style="max-width:560px;background:${TURF};border:1px solid ${LINE}">
<tr><td class="pad" style="padding:20px 36px">
  <a href="${origin}" style="text-decoration:none"><img src="${origin}/apple-touch-icon.png" width="44" height="44" alt="" style="vertical-align:middle;border:0;border-radius:9px"><span style="padding-left:12px;vertical-align:middle;font:900 26px/1 ${DISPLAY};letter-spacing:1px;text-transform:uppercase;color:${RAIL}">Caballos</span></a>
</td></tr>
<tr><td>${FINISH}</td></tr>
<tr><td class="pad" style="padding:34px 36px 30px;font:400 16px/1.6 ${BODY};color:${RAIL}">
  <h1 class="title" style="margin:0 0 18px;font:900 42px/1 ${DISPLAY};text-transform:uppercase;color:${RAIL}">${esc(title)}</h1>
  ${lines.map((line) => `<p style="margin:0 0 14px">${esc(line)}</p>`).join("\n  ")}
  ${facts.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;border-bottom:1px solid ${LINE}">
  ${facts.map(([label, value]) => `<tr><td style="padding:10px 12px 10px 0;border-top:1px solid ${LINE};font:400 14px/1.4 ${BODY};color:${CHALK}">${esc(label)}</td><td align="right" style="padding:10px 0;border-top:1px solid ${LINE};font:600 15px/1.4 ${BODY};color:${RAIL}">${esc(value)}</td></tr>`).join("\n  ")}
  </table>` : ""}
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0 0"><tr><td bgcolor="${SODIUM}" style="background:${SODIUM};mso-padding-alt:15px 28px">
    <a href="${esc(action.url)}" style="display:inline-block;padding:15px 28px;font:900 20px/1 ${DISPLAY};letter-spacing:1px;text-transform:uppercase;text-decoration:none;color:${NIGHT}">${esc(action.label)}</a>
  </td></tr></table>
</td></tr>
${places ? `<tr><td class="pad" style="padding:0 36px 14px">
  <h2 style="margin:0 0 4px;padding-top:24px;border-top:1px solid ${LINE};font:900 24px/1.1 ${DISPLAY};text-transform:uppercase;color:${RAIL}">Por dónde empezar</h2>
  ${places.map((p) => `<p style="margin:14px 0;font:400 15px/1.5 ${BODY};color:${CHALK}"><a href="${esc(p.url)}" style="font-weight:600;${link}">${esc(p.name)}</a><br>${esc(p.text)}</p>`).join("\n  ")}
</td></tr>` : ""}
<tr><td class="pad" bgcolor="${NIGHT}" style="padding:20px 36px 24px;background:${NIGHT};border-top:1px solid ${LINE};font:400 13px/1.6 ${BODY};color:${CHALK}">
  <p style="margin:0 0 10px">${esc(note)}</p>
  <p style="margin:0">Este buzón no recibe respuestas. <a href="${origin}/privacidad" style="${link}">Aviso de privacidad</a></p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}
