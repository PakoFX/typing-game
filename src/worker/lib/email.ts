import type { Env } from "../index";

export const emailEnabled = (env: Env) => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

interface Message {
  to: string;
  subject: string;
  /** Texto propio, sin nada escrito por la persona salvo su usuario, que no admite HTML. */
  lines: string[];
  action: { label: string; url: string };
}

/** Manda un correo con Resend. Lanza si no lo acepta. */
export async function sendEmail(env: Env, { to, subject, lines, action }: Message): Promise<void> {
  const res = await fetch(`${env.SERVICES_BASE ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      subject,
      text: [...lines, `${action.label}: ${action.url}`, IGNORE].join("\n\n"),
      html: `<div style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#10201a;max-width:480px">
${lines.map((line) => `<p>${line}</p>`).join("\n")}
<p><a href="${action.url}" style="display:inline-block;padding:12px 20px;background:#ffb43c;color:#10201a;font-weight:bold;text-decoration:none">${action.label}</a></p>
<p style="color:#5b6b63;font-size:14px">${IGNORE}</p>
</div>`,
    }),
    signal: AbortSignal.timeout(8000),
  });
  // Solo el código: el cuerpo de la respuesta puede repetir la dirección.
  if (!res.ok) throw new Error(`Resend respondió ${res.status}`);
}

const IGNORE = "Si no lo pediste, ignora este mensaje: no cambia nada.";
