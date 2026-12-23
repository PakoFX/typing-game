/**
 * Google y Resend simulados, para probar las cuentas en local sin llaves.
 *
 *   bun run scripts/fake-services.ts
 *
 * y en .dev.vars: SERVICES_BASE=http://127.0.0.1:8799, más cualquier valor en
 * GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y RESEND_API_KEY.
 * Los correos «enviados» se leen en http://127.0.0.1:8799.
 */
const PORT = 8799;
const codes = new Map<string, { email: string; nonce: string; aud: string; challenge: string }>();
const inbox: { to: string[]; subject: string; html: string; text: string }[] = [];
const page = (body: string) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;max-width:640px;margin:30px auto;padding:0 16px">${body}`, {
    headers: { "content-type": "text/html" },
  });
const b64 = (value: string | ArrayBuffer) => Buffer.from(value as string).toString("base64url");

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const q = url.searchParams;
    if (url.pathname === "/authorize") {
      const email = q.get("email");
      const back = new URL(q.get("redirect_uri")!);
      if (back.hostname !== "127.0.0.1" && back.hostname !== "localhost") return new Response("solo local", { status: 400 });
      back.searchParams.set("state", q.get("state")!);
      if (!email) {
        const hidden = [...q].map(([k, v]) => `<input type="hidden" name="${k}" value="${Bun.escapeHTML(v)}">`).join("");
        back.searchParams.set("error", "access_denied");
        return page(`<h1>Google simulado</h1><form>${hidden}<label>Correo <input name="email" type="email" required value="prueba@gmail.com"></label>
          <button>Entrar</button></form><p><a href="${Bun.escapeHTML(back.toString())}">Cancelar</a></p>`);
      }
      const code = crypto.randomUUID();
      codes.set(code, { email, nonce: q.get("nonce")!, aud: q.get("client_id")!, challenge: q.get("code_challenge")! });
      back.searchParams.set("code", code);
      return Response.redirect(back.toString(), 302);
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(await req.text());
      const grant = codes.get(form.get("code") ?? "");
      codes.delete(form.get("code") ?? "");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(form.get("code_verifier") ?? ""));
      if (!grant || b64(digest) !== grant.challenge) return Response.json({ error: "invalid_grant" }, { status: 400 });
      const claims = {
        iss: "https://accounts.google.com", aud: grant.aud, nonce: grant.nonce, email: grant.email,
        email_verified: true, sub: `falso-${grant.email}`, exp: Math.floor(Date.now() / 1000) + 3600,
      };
      return Response.json({ id_token: `${b64("{}")}.${b64(JSON.stringify(claims))}.sin-firma` });
    }
    if (url.pathname === "/emails") {
      inbox.unshift(await req.json());
      return Response.json({ id: crypto.randomUUID() });
    }
    if (url.pathname === "/inbox.json") return Response.json(inbox);
    return page(`<h1>Buzón de prueba</h1>${inbox.map((m) =>
      `<article style="border:1px solid #ccc;padding:12px;margin:12px 0"><b>${Bun.escapeHTML(m.subject)}</b><br>Para: ${Bun.escapeHTML(m.to.join(", "))}<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${Bun.escapeHTML(`<base target="_blank">${m.html}`)}" style="width:100%;height:760px;border:0"></iframe></article>`,
    ).join("") || "<p>Vacío.</p>"}`);
  },
});
console.log(`Google y Resend simulados en http://127.0.0.1:${PORT}`);
