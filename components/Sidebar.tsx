"use client";

import { ChevronsUpDown, Download, FolderPlus, Hammer, Home as HomeIcon, Search, X } from "lucide-react";
import { useMemo } from "react";
import { attachLatexPdfs, buildTree, countFiles, matches } from "@/lib/tree";
import type { ExtractStatus, FileEntry, LatexQueue } from "@/lib/types";
import { FileCard } from "./FileCard";
import { ThemeToggle } from "./ThemeToggle";
import { FolderNode, type TreeActions } from "./FolderNode";

interface Props {
  root: string;
  configured: boolean;
  files: FileEntry[];
  folders: string[];
  query: string;
  setQuery: (q: string) => void;
  actions: Omit<TreeActions, "query">;
  extract: ExtractStatus | null;
  notice: string;
  onHome: () => void;
  onNewSubject: () => void;
  onZip: () => void;
  onCollapseAll: (keys: string[]) => void;
  onRetry: (path: string) => void;
  retrying: Set<string>;
  queue: LatexQueue | null;
  onCompileAll: () => void;
  onCancelQueue: () => void;
  onDismissLatex: (path?: string) => void;
  onRetryLatex: (path: string) => void;
}

const iconBtn =
  "inline-flex h-8 min-w-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-line bg-panel px-2 text-muted shadow-card transition hover:border-accent hover:bg-accent-soft hover:text-accent";

function explainError(message: string): string {
  if (/Defender|borrado/i.test(message)) return "Windows (Defender) ha bloqueado o borrado archivos de este PDF. Suele ser un falso positivo.";
  if (/encrypt|password|cifrad/i.test(message)) return "El PDF está protegido con contraseña.";
  if (/corrupt|broken|damaged|cannot open|failed to open|no such file|format/i.test(message)) return "El PDF está dañado o a medio copiar.";
  return String(message).replace(/'[A-Za-z]:[^']*'/g, "el archivo");
}

export function Sidebar(p: Props) {
  const tree = useMemo(() => buildTree(attachLatexPdfs(p.files), p.folders), [p.files, p.folders]);
  const query = p.query.trim().toLowerCase();
  const visible = useMemo(() => (query ? p.files.filter((f) => matches(f, query)).length : 1), [p.files, query]);
  const errors = p.extract?.errors ? Object.keys(p.extract.errors) : [];
  const latexErrors = Object.entries(p.queue?.items || {}).filter(([, it]) => it.state === "error");

  const allKeys = () => {
    const keys: string[] = [];
    const walk = (n: typeof tree) => n.folders.forEach((c) => { keys.push(c.path.toLowerCase()); walk(c); });
    walk(tree);
    return keys;
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto overscroll-contain p-5">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-[22px] font-extrabold tracking-tight">Apuntes</h1>
          <button
            type="button"
            onClick={p.onHome}
            title="Volver a mis carpetas"
            className="ml-auto flex items-center gap-1.5 rounded-full border border-line bg-surface2 px-3 py-1.5 text-xs font-bold transition hover:border-accent hover:bg-accent-soft hover:text-accent"
          >
            <HomeIcon size={13} /> Inicio
          </button>
          <ThemeToggle />
        </div>
        <p className="mt-1 truncate text-xs text-muted [direction:rtl] text-left" title={p.root}>
          {p.root || "Sin carpeta"}
        </p>
      </div>

      {p.notice && (
        <p className="rounded-xl border border-amber-300/60 bg-amber-500/10 px-3 py-2.5 text-[13px] leading-snug text-warn">{p.notice}</p>
      )}

      <label className="relative block">
        <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={p.query}
          onChange={(e) => p.setQuery(e.target.value)}
          placeholder="Buscar en todas las asignaturas…"
          className="w-full rounded-xl border border-line bg-surface2 py-2.5 pr-3 pl-10 text-sm transition focus:border-accent focus:bg-panel focus:ring-4 focus:ring-accent/20 focus:outline-none"
        />
      </label>

      <div className="mt-1 flex items-center justify-between text-[11px] font-extrabold tracking-[.09em] text-muted uppercase">
        <span>Asignaturas</span>
        <span className="flex gap-1.5">
          <button type="button" className={iconBtn} title="Nueva asignatura" onClick={p.onNewSubject}>
            <FolderPlus size={15} />
          </button>
          <button type="button" className={iconBtn} title="Compilar en segundo plano el LaTeX de todos los PDF que no lo tengan al día" onClick={p.onCompileAll}>
            <Hammer size={15} /> <span className="text-xs font-bold">LaTeX</span>
          </button>
          <button type="button" className={iconBtn} title="Descargar un ZIP con todos los PDF generados desde LaTeX" onClick={p.onZip}>
            <Download size={15} /> <span className="text-xs font-bold">ZIP</span>
          </button>
          <button type="button" className={iconBtn} title="Plegar / desplegar todo" onClick={() => p.onCollapseAll(allKeys())}>
            <ChevronsUpDown size={15} />
          </button>
        </span>
      </div>

      {p.extract?.running ? (
        <div className="truncate rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent" title={p.extract.current}>
          Extrayendo texto e imágenes {p.extract.done + 1}/{p.extract.total} · {(p.extract.current || "").split("/").pop()}
        </div>
      ) : errors.length > 0 ? (
        <div className="rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs text-warn">
          <b>{errors.length === 1 ? "No se pudo extraer 1 PDF" : `No se pudieron extraer ${errors.length} PDF`}</b>
          <ul className="mt-2 grid gap-2">
            {errors.map((path) => {
              const parts = path.split("/");
              const name = parts.pop();
              return (
                <li key={path} className="rounded-lg border border-amber-400/40 bg-panel p-2.5">
                  <div className="font-bold [overflow-wrap:anywhere]">{name}</div>
                  <div className="text-[11px] opacity-70">{parts.join(" › ")}</div>
                  <div className="my-1 [overflow-wrap:anywhere]">{explainError(p.extract!.errors![path])}</div>
                  <button
                    type="button"
                    disabled={p.retrying.has(path)}
                    onClick={() => p.onRetry(path)}
                    className="rounded-md border border-amber-500/60 px-2.5 py-1 text-xs font-bold transition hover:bg-amber-500/15 disabled:opacity-60"
                  >
                    {p.retrying.has(path) ? "Extrayendo…" : "Reintentar"}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {p.queue?.running && (
        <div className="rounded-xl bg-accent-soft px-3 py-2.5 text-xs text-accent">
          <div className="flex items-center gap-2">
            <b className="min-w-0 flex-1 truncate" title={p.queue.current.join(", ")}>
              Compilando LaTeX {Math.min(p.queue.done + 1, p.queue.total)}/{p.queue.total}
              {p.queue.current[0] ? " · " + p.queue.current[0].split("/").pop() : ""}
            </b>
            {p.queue.queued > 0 && (
              <button type="button" onClick={p.onCancelQueue} className="rounded-md border border-accent/40 px-2 py-0.5 font-bold transition hover:bg-accent/15">
                Cancelar
              </button>
            )}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-accent/20">
            <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${p.queue.total ? (p.queue.done / p.queue.total) * 100 : 0}%` }} />
          </div>
        </div>
      )}
      {latexErrors.length > 0 && (
        <div className="rounded-xl bg-rose-500/10 px-3 py-2.5 text-xs text-danger">
          <div className="flex items-center gap-2">
            <b className="flex-1">{latexErrors.length === 1 ? "1 LaTeX no se pudo compilar" : `${latexErrors.length} LaTeX no se pudieron compilar`}</b>
            <button type="button" title="Descartar todos" onClick={() => p.onDismissLatex()} className="grid size-6 place-items-center rounded-md hover:bg-rose-500/15">
              <X size={14} />
            </button>
          </div>
          <ul className="mt-2 grid gap-2">
            {latexErrors.map(([path, it]) => (
              <li key={path} className="rounded-lg border border-rose-400/40 bg-panel p-2.5">
                <div className="font-bold [overflow-wrap:anywhere]">{path.split("/").pop()}</div>
                <div className="my-1 [overflow-wrap:anywhere] text-fg/80">{it.error}</div>
                <div className="flex flex-wrap gap-1.5">
                  {it.tex && (
                    <button type="button" onClick={() => p.actions.onOpenTex(path)} className="rounded-md border border-rose-500/50 px-2.5 py-1 font-bold transition hover:bg-rose-500/15">
                      Ver en el Taller
                    </button>
                  )}
                  <button type="button" onClick={() => p.onRetryLatex(path)} className="rounded-md border border-rose-500/50 px-2.5 py-1 font-bold transition hover:bg-rose-500/15">
                    Reintentar
                  </button>
                  <button type="button" onClick={() => p.onDismissLatex(path)} className="rounded-md px-2.5 py-1 font-semibold opacity-70 transition hover:opacity-100">
                    Descartar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2">
        {!p.configured ? (
          <div className="rounded-xl border border-dashed border-strong p-4 text-[13px] leading-relaxed text-muted">
            <b className="text-fg">Elige tu carpeta de asignaturas.</b>
            <br />
            Debe contener una carpeta por asignatura y, dentro de cada una, su temario (PDF, .tex, .md). Vuelve a Inicio para añadirla.
          </div>
        ) : countFiles(tree) === 0 && tree.folders.size === 0 ? (
          <div className="rounded-xl border border-dashed border-strong p-4 text-center text-sm text-muted">Esta carpeta no tiene archivos todavía.</div>
        ) : (
          <>
            {[...tree.folders.values()].map((n) => (
              <FolderNode key={n.path} node={n} depth={0} a={{ ...p.actions, query }} />
            ))}
            {tree.files.filter((f) => matches(f, query)).map((file) => (
              <FileCard
                key={file.path}
                file={file}
                active={p.actions.currentPath === file.path}
                activeView={p.actions.currentPath === file.path ? p.actions.currentView : null}
                failed={p.actions.failed.has(file.path)}
                latex={p.actions.latex[file.path]}
                onCompile={p.actions.onCompile}
                onOpen={p.actions.onOpen}
                onRename={p.actions.onRename}
                onExtract={p.actions.onExtract}
                onStats={p.actions.onStats}
              />
            ))}
          </>
        )}
        {query && visible === 0 && (
          <div className="rounded-xl border border-dashed border-strong p-4 text-center text-sm text-muted">No hay archivos con ese filtro.</div>
        )}
      </div>
    </div>
  );
}
