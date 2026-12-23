/** Cookies, comprobación de origen y utilidades de respuesta. */

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null; // cookie corrupta: es como no traerla
      }
    }
  }
  return null;
}

/**
 * Nombre real de una cookie nuestra. __Host- impide que otro sitio bajo el
 * mismo dominio raíz la plante; exige https, así que en local no se usa.
 */
export const hostCookie = (request: Request, name: string) => (isSecure(request) ? `__Host-${name}` : name);

export interface CookieOptions {
  maxAge?: number;
  secure: boolean;
  path?: string;
}

export function buildCookie(name: string, value: string, opts: CookieOptions): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path ?? "/"}`,
    "HttpOnly",
    // Lax basta y mantiene la protección CSRF que SameSite=None tiraría a la basura.
    "SameSite=Lax",
  ];
  // Secure rompe la cookie en http://localhost, así que sigue al protocolo real.
  if (opts.secure) parts.push("Secure");
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
  return parts.join("; ");
}

export function clearCookie(name: string, secure: boolean): string {
  return buildCookie(name, "", { maxAge: 0, secure });
}

export const isSecure = (request: Request) => new URL(request.url).protocol === "https:";

/**
 * Defensa CSRF explícita, encima de SameSite=Lax. Es más simple y más difícil de
 * estropear que el double-submit token en una SPA, y no necesita cooperación
 * del cliente. Se aplica también a login y registro: el CSRF de login es un
 * ataque real e infravalorado (te loguea en la cuenta del atacante).
 */
export function checkOrigin(request: Request): boolean {
  return !["POST", "PUT", "PATCH", "DELETE"].includes(request.method) || isSameOrigin(request);
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  // Sin Origin no se acepta: los navegadores lo mandan siempre en estas peticiones.
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export const json = (data: unknown, init?: ResponseInit) =>
  Response.json(data, {
    ...init,
    headers: { "cache-control": "no-store", ...(init?.headers ?? {}) },
  });

export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  json({ error, ...extra }, { status });

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** El cuerpo JSON como objeto. Uno ausente o mal formado equivale a vacío. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
