import type { Env } from "../index";
import type { EmailContent } from "./email-messages";
import { renderEmail } from "./email-template";
import { DAILY_MAX, DAILY_ROUTINE_MAX, spendDailyMail } from "./mail-quota";

export const emailEnabled = (env: Env) => Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

/** Aparta un envío del tope del día y lo manda. */
export async function sendEmail(env: Env, to: string, content: EmailContent): Promise<void> {
  await spendDailyMail(env, content.security ? DAILY_MAX : DAILY_ROUTINE_MAX);
  await deliverEmail(env, to, content);
}

/** Manda un correo con Resend, ya apartado del tope. Lanza si no lo acepta. */
export async function deliverEmail(env: Env, to: string, content: EmailContent): Promise<void> {
  const res = await fetch(`${env.SERVICES_BASE ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.EMAIL_FROM, to: [to], subject: content.subject, ...renderEmail(env.APP_ORIGIN, content),
    }),
    signal: AbortSignal.timeout(8000),
  });
  // Solo el código: el cuerpo de la respuesta puede repetir la dirección.
  if (!res.ok) throw new Error(`Resend respondió ${res.status}`);
}

/**
 * Aviso de algo que ya pasó. Va aparte de la respuesta y su fallo solo se
 * registra: el cambio está hecho con o sin correo.
 */
export function notify(env: Env, ctx: ExecutionContext, to: string | null | undefined, content: EmailContent) {
  if (to) inBackground(env, ctx, async () => sendEmail(env, to, content));
}

/** Igual, al correo que tenga la cuenta. Buscarlo tampoco puede tirar la respuesta. */
export function notifyUser(env: Env, ctx: ExecutionContext, userId: string, content: EmailContent) {
  inBackground(env, ctx, async () => {
    const row = await env.DB.prepare("SELECT email FROM users WHERE id = ?")
      .bind(userId).first<{ email: string | null }>();
    if (row?.email) await sendEmail(env, row.email, content);
  });
}

function inBackground(env: Env, ctx: ExecutionContext, task: () => Promise<void>) {
  if (emailEnabled(env)) ctx.waitUntil(task().catch((err) => console.error("aviso por correo", err)));
}
