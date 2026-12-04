import type { ApiResult } from "./types";

/**
 * Dirección del backend Python. Vacía en local (Next.js reenvía /api y /files al backend);
 * en Vercel es http://127.0.0.1:8000 y el navegador llama directamente al backend de este PC.
 */
export const API_BASE = process.env.NEXT_PUBLIC_APUNTES_API ?? "";

/** Rutas "/api/..." o "/files/..." → URL completa del backend. */
export const apiUrl = (url: string) => (url.startsWith("/") ? API_BASE + url : url);

/** Origen del backend (para validar los mensajes de sus iframes). */
export const apiOrigin = () => (API_BASE ? new URL(API_BASE).origin : location.origin);

/** Protocolo registrado en Windows (scripts/protocolo.ps1) que abre el backend en una terminal. */
export const LAUNCH_URL = "pdf2latex://start";

const OLD_SERVER =
  "El servidor no reconoce esta petición. Cierra el servidor Python y vuelve a ejecutarlo (sigue abierta una versión antigua).";

export async function getJson<T = unknown>(url: string): Promise<T & ApiResult> {
  const res = await fetch(apiUrl(url), { cache: "no-store" });
  const text = await res.text();
  try {
    return JSON.parse(text) as T & ApiResult;
  } catch {
    return { ok: false, error: OLD_SERVER } as T & ApiResult;
  }
}

export async function postJson<T = unknown>(url: string, body: unknown = {}): Promise<T & ApiResult> {
  const res = await fetch(apiUrl(url), {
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

export const filesUrl = (path: string) => API_BASE + "/files/" + path.split("/").map(encodeURIComponent).join("/");
