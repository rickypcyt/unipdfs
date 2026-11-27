"use client";

import { BarChart3, Hammer, LoaderCircle, Pencil, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { filesUrl } from "@/lib/api";
import { pageLabel, prettyName } from "@/lib/tree";
import type { FileEntry, LatexItem, View } from "@/lib/types";

interface Props {
  file: FileEntry;
  active: boolean;
  activeView: View | null;
  failed: boolean;
  latex?: LatexItem;
  onCompile: (file: FileEntry) => void;
  onOpen: (file: FileEntry, view: View) => void;
  onRename: (file: FileEntry, newName: string) => Promise<void>;
  onExtract: (file: FileEntry) => void;
  onStats: (file: FileEntry) => void;
}

const KIND_STYLE: Record<string, string> = {
  pdf: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
  md: "bg-violet-500/12 text-violet-600 dark:text-violet-300",
  tex: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300",
};

const BADGE = {
  ok: "bg-emerald-500/12 text-ok",
  warn: "bg-amber-500/14 text-warn",
  latex: "bg-accent-soft text-accent",
  err: "bg-rose-500/12 text-danger",
  wait: "bg-surface2 text-muted",
};

function Badge({ kind, title, children }: { kind: keyof typeof BADGE; title?: string; children: React.ReactNode }) {
  return (
    <span title={title} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${BADGE[kind]}`}>
      {children}
    </span>
  );
}

function ToolButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className="grid size-7.5 place-items-center rounded-lg border border-line bg-panel text-muted transition hover:border-accent hover:bg-accent-soft hover:text-accent"
    >
      {children}
    </button>
  );
}

const VIEWS: [View, string][] = [
  ["pdf", "PDF"],
  ["txt", "Texto"],
  ["md", "Markdown"],
  ["tex", "LaTeX"],
];

export function FileCard({ file, active, activeView, failed, latex, onCompile, onOpen, onRename, onExtract, onStats }: Props) {
  const kind = file.kind || "pdf";
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(file.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    if (!renaming) return;
    finished.current = false;
    const el = inputRef.current;
    if (el) {
      el.focus();
      el.setSelectionRange(0, file.name.replace(/\.pdf$/i, "").length);
    }
  }, [renaming, file.name]);

  const commit = async () => {
    if (finished.current) return;
    finished.current = true;
    const next = name.trim();
    setRenaming(false);
    if (next && next !== file.name) await onRename(file, next);
  };

  const badge = file.generated ? (
    <Badge kind="latex">versión LaTeX</Badge>
  ) : kind === "pdf" ? (
    <>
      {file.extracted ? (
        <Badge kind="ok">texto listo</Badge>
      ) : failed ? (
        <Badge kind="err">error al extraer</Badge>
      ) : (
        <Badge kind="wait">pendiente</Badge>
      )}
      {latex?.state === "queued" && <Badge kind="wait">LaTeX en cola</Badge>}
      {latex?.state === "running" && (
        <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
          <LoaderCircle size={11} className="animate-spin" /> compilando LaTeX
        </span>
      )}
      {latex?.state === "error" && <Badge kind="err" title={latex.error}>error de LaTeX</Badge>}
      {file.garbled ? (
        <Badge kind="warn" title="La fuente de estas páginas está dañada en el PDF: se muestran como imagen">
          {file.garbled} págs. como imagen
        </Badge>
      ) : null}
    </>
  ) : null;

  const primary: View = kind === "pdf" ? "pdf" : "tex";

  return (
    <article
      data-path={file.path}
      className={`grid gap-2.5 rounded-xl border p-3 shadow-card transition duration-200 ${
        active
          ? "border-accent bg-accent-soft ring-[3px] ring-accent/25"
          : "border-line bg-panel hover:-translate-y-px hover:border-strong hover:shadow-[var(--shadow-lift)]"
      }`}
    >
      <div className="flex items-start gap-2">
        {renaming ? (
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                finished.current = true;
                setRenaming(false);
              }
            }}
            onBlur={commit}
            className="h-8 min-w-0 flex-1 rounded-lg border-2 border-accent bg-panel px-2.5 text-sm outline-none"
          />
        ) : (
          <a
            href={kind === "pdf" ? filesUrl(file.path) : "#"}
            title={file.path}
            onClick={(e) => {
              e.preventDefault();
              onOpen(file, primary);
            }}
            className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 text-inherit no-underline"
          >
            <span className="text-sm leading-snug font-semibold tracking-tight [overflow-wrap:anywhere]">
              {prettyName(file.name).replace(/\.(md|tex)$/i, "")}
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${KIND_STYLE[kind]}`}>
                {kind.toUpperCase()}
              </span>
              {file.pages ? <span>{pageLabel(file.pages)}</span> : null}
              {badge}
            </span>
          </a>
        )}
        {!renaming && (
          <div className="flex shrink-0 gap-1">
            <ToolButton title={kind === "pdf" ? "Renombrar" : "Editar en el Taller"} onClick={() => (kind === "pdf" ? (setName(file.name), setRenaming(true)) : onOpen(file, "tex"))}>
              <Pencil size={14} />
            </ToolButton>
            {kind === "pdf" && !file.generated && (
              <>
                <ToolButton title="Rehacer la extracción de texto e imágenes" onClick={() => onExtract(file)}>
                  <RefreshCw size={14} />
                </ToolButton>
                <ToolButton title="Compilar el LaTeX en segundo plano (sin abrir el Taller)" onClick={() => onCompile(file)}>
                  <Hammer size={14} />
                </ToolButton>
                <ToolButton title="Contar caracteres: PDF original, texto, Markdown y LaTeX" onClick={() => onStats(file)}>
                  <BarChart3 size={14} />
                </ToolButton>
              </>
            )}
          </div>
        )}
      </div>

      {kind === "pdf" && (
        <div className={`grid gap-1.5 ${file.generated ? "grid-cols-1" : "grid-cols-4"}`}>
          {(file.generated ? VIEWS.slice(0, 1) : VIEWS).map(([view, label]) => (
            <ViewButton key={view} on={active && activeView === view} label={label} onClick={() => onOpen(file, view)} />
          ))}
        </div>
      )}

      {file.latexPdf && (
        <button
          type="button"
          title={"Ver el PDF generado desde el LaTeX (" + file.latexPdf.split("/").pop() + ")"}
          onClick={() => onOpen(file, "latexpdf")}
          className={`rounded-lg px-2 py-1.5 text-xs font-bold transition ${
            active && activeView === "latexpdf" ? "bg-accent text-white dark:text-slate-900" : "bg-accent-soft text-accent hover:brightness-95"
          }`}
        >
          PDF LaTeX
        </button>
      )}
    </article>
  );
}

function ViewButton({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={"Ver en " + label}
      onClick={onClick}
      className={`rounded-lg border px-1 py-1.5 text-xs font-semibold transition ${
        on
          ? "border-accent bg-accent text-white shadow-md shadow-accent/30 dark:text-slate-900"
          : "border-line bg-panel hover:border-accent hover:bg-accent-soft hover:text-accent"
      }`}
    >
      {label}
    </button>
  );
}
