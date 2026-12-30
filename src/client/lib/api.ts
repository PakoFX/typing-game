/** `reason` es la clave que el programa entiende; `message`, lo que lee la persona. */
export class ApiError extends Error {
  constructor(message: string, readonly reason?: string) { super(message); }
}

async function readResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string; reason?: string } | null;
    throw new ApiError(data?.error ?? `Error ${res.status}`, data?.reason);
  }
  try {
    return await res.json() as T;
  } catch {
    throw new Error("Respuesta del servidor no válida.");
  }
}

export async function fetcher<T>(url: string, signal?: AbortSignal): Promise<T> {
  return readResponse<T>(await fetch(url, { signal }));
}

export async function post<T = Record<string, unknown>>(
  url: string, body: unknown = {}, signal?: AbortSignal,
): Promise<T> {
  return readResponse<T>(await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }));
}

/** El BLOB del fantasma viaja en base64: es lo único que sobrevive a JSON. */
export function decodeBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
