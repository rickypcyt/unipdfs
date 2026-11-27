// localStorage con tolerancia a fallos (modo privado, almacenamiento bloqueado…).
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento */
  }
}

export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* sin almacenamiento */
  }
}

/** Página (diapositiva) en la que estás en cada PDF; se comparte entre PDF, Texto, Markdown y LaTeX. */
export const pageMemory = {
  map(): Record<string, number> {
    return readJson<Record<string, number>>("pagepos", {});
  },
  get(path: string | null | undefined): number {
    return (path && this.map()[path]) || 1;
  },
  set(path: string, n: number): void {
    const page = Math.trunc(n);
    if (!path || !(page > 0)) return;
    const map = this.map();
    if (map[path] === page) return;
    map[path] = page;
    writeJson("pagepos", map);
  },
  move(from: string, to: string): void {
    const map = this.map();
    if (map[from]) {
      map[to] = map[from];
      delete map[from];
      writeJson("pagepos", map);
    }
  },
};
