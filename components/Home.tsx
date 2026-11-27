"use client";

import { FolderOpen, Plus, TriangleAlert, X } from "lucide-react";
import type { RecentRoot } from "@/lib/types";
import { ThemeToggle } from "./ThemeToggle";

interface Props {
  recent: RecentRoot[];
  current: string;
  busy: boolean;
  onEnter: (path: string) => void;
  onForget: (path: string) => void;
  onAdd: () => void;
}

export function Home({ recent, current, busy, onEnter, onForget, onAdd }: Props) {
  const cur = current.toLowerCase();
  // Si varias carpetas se llaman igual ("TEMAS"), se antepone la carpeta contenedora para distinguirlas.
  const dup = new Set(recent.map((r) => r.name).filter((n, i, all) => all.indexOf(n) !== i));
  const label = (r: RecentRoot) => {
    if (!dup.has(r.name)) return r.name;
    const parts = r.path.split(/[\\/]/).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 2] + " / " + r.name : r.name;
  };
  return (
    <div
      className="fixed inset-0 z-50 animate-[fade-in_.25s_ease-out] overflow-y-auto bg-bg"
      style={{
        backgroundImage:
          "radial-gradient(900px 420px at 15% -10%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 60%), radial-gradient(700px 380px at 95% 0%, rgba(14,165,233,.12), transparent 60%)",
      }}
    >
      <ThemeToggle className="fixed top-5 right-6 z-10 size-9" />
      <div className="mx-auto max-w-5xl px-7 py-16 sm:py-20">
        <h1 className="mb-2 bg-gradient-to-br from-fg via-fg to-accent bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
          Mis carpetas
        </h1>
        <p className="mb-10 text-base text-muted">Elige una carpeta para entrar a sus asignaturas.</p>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
          {recent.map((r) => {
            const isCurrent = r.path.toLowerCase() === cur;
            return (
              <div
                key={r.path}
                role="button"
                tabIndex={0}
                title={r.path}
                onClick={() => r.exists && onEnter(r.path)}
                onKeyDown={(e) => e.key === "Enter" && r.exists && onEnter(r.path)}
                className={`group relative flex min-h-40 cursor-pointer flex-col gap-2 rounded-2xl border p-5 shadow-card backdrop-blur transition duration-200 hover:-translate-y-1 hover:border-accent hover:shadow-[var(--shadow-lift)] hover:ring-4 hover:ring-accent/20 ${
                  isCurrent ? "border-accent bg-accent-soft" : "border-line bg-panel/80"
                } ${r.exists ? "" : "opacity-60"}`}
              >
                <span className="grid size-12 place-items-center rounded-xl bg-accent-soft text-accent">
                  {r.exists ? <FolderOpen size={24} /> : <TriangleAlert size={24} />}
                </span>
                {isCurrent && (
                  <span className="absolute top-4 right-12 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white dark:text-slate-900">
                    Abierta
                  </span>
                )}
                <span className="mt-auto text-lg font-bold tracking-tight break-words">{label(r)}</span>
                <span className="truncate text-xs text-muted [direction:rtl] text-left">{r.path}</span>
                <button
                  type="button"
                  title="Olvidar esta carpeta (no se borra nada)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onForget(r.path);
                  }}
                  className="absolute top-3 right-3 grid size-7 place-items-center rounded-lg text-muted opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-rose-500/15 hover:text-danger"
                >
                  <X size={15} />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAdd}
            disabled={busy}
            className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-strong p-5 text-base font-bold text-accent transition hover:bg-accent-soft disabled:opacity-60"
          >
            <Plus size={26} />
            {busy ? "Eligiendo carpeta…" : "Añadir carpeta…"}
          </button>
        </div>
      </div>
    </div>
  );
}
