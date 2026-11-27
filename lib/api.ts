import type { ApiResult } from "./types";

const OLD_SERVER =
  "El servidor no reconoce esta petición. Cierra el servidor Python y vuelve a ejecutarlo (sigue abierta una versión antigua).";

export async function getJson<T = unknown>(url: string): Promise<T & ApiResult> {
  const res = await fetch(url, { cache: "no-store" });
  const text = await res.text();
  try {
    return JSON.parse(text) as T & ApiResult;
  } catch {
    return { ok: false, error: OLD_SERVER } as T & ApiResult;
  }
}

export async function postJson<T = unknown>(url: string, body: unknown = {}): Promise<T & ApiResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  try {
    return JSON.parse(text) as T & ApiResult;
  } catch {
    return { ok: false, error: OLD_SERVER } as T & ApiResult;
  }
}

/** Versión que nunca lanza: devuelve { ok:false } si el servidor no responde. */
export async function safeGet<T = unknown>(url: string): Promise<T & ApiResult> {
  try {
    return await getJson<T>(url);
  } catch {
    return { ok: false, error: "Servidor no disponible" } as T & ApiResult;
  }
}

export async function safePost<T = unknown>(url: string, body: unknown = {}): Promise<T & ApiResult> {
  try {
    return await postJson<T>(url, body);
  } catch {
    return { ok: false, error: "Servidor no disponible" } as T & ApiResult;
  }
}

export const filesUrl = (path: string) => "/files/" + path.split("/").map(encodeURIComponent).join("/");
