"use client";

import { marked } from "marked";
import {
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Download,
  FileText,
  LoaderCircle,
  Play,
  Plus,
  Printer,
  Repeat,
  Save,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { safeGet, safePost } from "@/lib/api";
import { pageMemory, readJson, writeJson } from "@/lib/storage";
import { useDialogs } from "./Dialogs";

interface Props {
  /** Archivo a abrir; `nonce` cambia cada vez para reabrir el mismo. */
  request: { path: string; nonce: number } | null;
  /** PDF abierto en el visor (para "PDF → Markdown"). */
  currentPdf: string | null;
  onClose: () => void;
}

type Pill = "" | "ok" | "warn" | "err" | "busy";

interface ReadResult {
  ok: boolean;
  error?: string;
  content: string;
  pdf?: { exists?: boolean; stale?: boolean; mtime?: number; published?: string };
}
interface CompileResult {
  ok: boolean;
  error?: string;
  log?: string;
  pdf: string;
  mtime?: number;
  published?: string;
}

const LINE_H = 14 * 1.55;
const PAD = 14;
const isTexExtract = (p: string | null) => !!p && /_extraido\/texto\.tex$/i.test(p);
const pdfSrc = (p: string, m?: number) =>
  "/files/" + p.split("/").map(encodeURIComponent).join("/") + "?v=" + (m || Date.now()) + "#view=FitH";

const btn =
  "inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3.5 text-[13px] font-semibold whitespace-nowrap shadow-card transition hover:border-accent hover:bg-accent-soft hover:text-accent disabled:pointer-events-none disabled:opacity-45";
const btnPrimary =
  "inline-flex h-9 items-center gap-2 rounded-lg border border-accent bg-accent px-3.5 text-[13px] font-semibold whitespace-nowrap text-white shadow-md shadow-accent/30 transition hover:bg-accent-hover disabled:pointer-events-none disabled:opacity-45 dark:text-slate-900";

const PILL: Record<Pill, { cls: string; Icon: typeof CircleCheck; spin?: boolean }> = {
  "": { cls: "bg-surface2 text-muted", Icon: CircleDot },
  ok: { cls: "bg-emerald-500/12 text-ok", Icon: CircleCheck },
  warn: { cls: "bg-amber-500/14 text-warn", Icon: CircleAlert },
  err: { cls: "bg-rose-500/12 text-danger", Icon: TriangleAlert },
  busy: { cls: "bg-accent-soft text-accent", Icon: LoaderCircle, spin: true },
};

export function Lab({ request, currentPdf, onClose }: Props) {
  const dlg = useDialogs();
  const edRef = useRef<HTMLTextAreaElement>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [dirty, setDirty] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [status, setStatus] = useState<{ t: string; k: Pill }>({ t: "Listo", k: "" });
  const [log, setLog] = useState<{ text: string; summary: string } | null>(null);
  const [preview, setPreview] = useState<{ src?: string; srcDoc?: string }>({});
  const [published, setPublished] = useState<string | null>(null);
  const [lastPdf, setLastPdf] = useState<string | null>(null);
  const [list, setList] = useState<string[]>([]);
  const [auto, setAuto] = useState(false);
  const [menu, setMenu] = useState(false);

  // Refs para que los temporizadores y atajos vean siempre el valor actual
  const state = useRef({ cur, text, dirty, compiling });
  useEffect(() => {
    state.current = { cur, text, dirty, compiling };
  });
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmatic = useRef(0);

  const isMd = !!cur && cur.toLowerCase().endsWith(".md");
  const say = useCallback((t: string, k: Pill = "") => setStatus({ t, k }), []);
  const stamp = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  useEffect(() => setAuto(readJson("labAuto", false)), []);

  const refreshList = useCallback(async (select?: string | null) => {
    const d = await safeGet<{ files?: { path: string }[] }>("/api/tex-files");
    const paths = (d.files || []).map((f) => f.path);
    if (select && !paths.includes(select)) paths.push(select);
    setList(paths);
  }, []);

  // ---- página (diapositiva) recordada: \diapo{N} enlaza el .tex con el PDF, el texto y el Markdown ----
  const pageKey = (path: string | null) => (isTexExtract(path) ? path!.replace(/_extraido\/texto\.tex$/i, ".pdf") : null);
  const diapos = (value: string) => {
    const out: { line: number; page: number }[] = [];
    value.split(/\r?\n/).forEach((ln, i) => {
      const m = /\\diapo\{([^}]*)\}/.exec(ln);
      const n = m && /\d+/.exec(m[1]);
      if (n) out.push({ line: i, page: parseInt(n[0], 10) });
    });
    return out;
  };
  const jumpToPage = (path: string, value: string) => {
    const key = pageKey(path);
    const ed = edRef.current;
    if (!key || !ed) return;
    const want = pageMemory.get(key);
    const all = diapos(value);
    if (!all.length) return;
    let t = all[0];
    all.forEach((d) => { if (d.page <= want) t = d; });
    programmatic.current = Date.now();
    ed.scrollTop = Math.max(0, PAD + t.line * LINE_H - 8);
  };
  const onScroll = () => {
    const { cur: path, text: value } = state.current;
    const key = pageKey(path);
    const ed = edRef.current;
    if (!key || !ed || Date.now() - programmatic.current < 250) return;
    const top = (ed.scrollTop - PAD) / LINE_H;
    const all = diapos(value);
    if (!all.length) return;
    let t = all[0];
    all.forEach((d) => { if (d.line <= top + 1) t = d; });
    pageMemory.set(key, t.page);
  };

  const summarize = (l: string) => {
    const lines = (l || "").split("\n");
    const bang = lines.findIndex((x) => x.startsWith("!"));
    if (bang >= 0) return lines.slice(bang, bang + 2).join(" ").slice(0, 160);
    const err = lines.find((x) => /error/i.test(x));
    return (err || lines.filter(Boolean).pop() || "").slice(0, 160);
  };

  const compile = useCallback(async () => {
    const { cur: path, text: value, compiling: busy } = state.current;
    if (!path || path.toLowerCase().endsWith(".md") || busy) return;
    if (autoTimer.current) clearTimeout(autoTimer.current);
    setCompiling(true);
    say("Compilando… (la primera vez descarga paquetes)", "busy");
    const d = await safePost<CompileResult>("/api/tex-compile", { path, content: value });
    setDirty(false);
    const raw = d.log || d.error || "";
    setLog(d.ok ? null : { text: raw, summary: summarize(raw) });
    if (d.ok) {
      setLastPdf(d.pdf);
      setPublished(d.published || null);
      setPreview({ src: pdfSrc(d.pdf, d.mtime) });
      say(d.published ? "Compilado · guardado como " + d.published.split("/").pop() : "Compilado " + stamp(), "ok");
    } else {
      say("Error de compilación", "err");
      setPreview((p) => (p.srcDoc ? { srcDoc: msg("No se pudo generar el PDF. Corrige el error del registro y pulsa Compilar.", true) } : p));
    }
    setCompiling(false);
  }, [say]);

  const open = useCallback(
    async (path: string, force = false) => {
      if (!force && state.current.dirty) {
        const ok = await dlg.confirm("Hay cambios sin guardar. ¿Descartarlos?", { title: "Cambios sin guardar", okText: "Descartar", danger: true });
        if (!ok) return;
      }
      const d = await safeGet<ReadResult>("/api/tex-read?path=" + encodeURIComponent(path));
      if (!d.ok) return say(d.error || "No se pudo abrir", "err");
      setCur(path);
      setText(d.content);
      state.current = { ...state.current, cur: path, text: d.content, dirty: false };
      setDirty(false);
      setPublished(null);
      setLog(null);
      refreshList(path);
      requestAnimationFrame(() => jumpToPage(path, d.content));
      if (path.toLowerCase().endsWith(".md")) return say("Listo", "ok");
      const pdf = path.replace(/\.tex$/i, ".pdf");
      const s = d.pdf || {};
      if (s.exists && !s.stale) {
        setLastPdf(pdf);
        setPublished(s.published || null);
        setPreview({ src: pdfSrc(pdf, s.mtime) });
        say("PDF guardado · sin recompilar", "ok");
      } else {
        setPreview({ srcDoc: msg(s.stale ? "El .tex cambió desde la última compilación: recompilando…" : "Generando el PDF por primera vez…") });
        compile();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dlg, say, refreshList, compile],
  );

  // Abrir cuando el padre lo pide
  useEffect(() => {
    if (request) open(request.path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  useEffect(() => { refreshList(null); }, [refreshList]);

  const save = useCallback(async () => {
    const { cur: path, text: value } = state.current;
    if (!path) return false;
    const d = await safePost("/api/tex-save", { path, content: value });
    if (d.ok) { setDirty(false); say("Guardado " + stamp(), "ok"); }
    else say(d.error || "No se pudo guardar", "err");
    return !!d.ok;
  }, [say]);

  const onChange = (value: string) => {
    setText(value);
    setDirty(true);
    say("Sin guardar", "warn");
    if (autoTimer.current) clearTimeout(autoTimer.current);
    const { cur: path } = state.current;
    if (auto && path && !path.toLowerCase().endsWith(".md")) {
      state.current = { ...state.current, text: value };
      autoTimer.current = setTimeout(compile, 2000);
    }
  };

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (state.current.dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menu]);

  const pdfOf = isMd ? lastPdf : (cur || "").replace(/\.tex$/i, ".pdf");
  const target = (!isMd && published) || pdfOf;
  const mdHtml = useMemo(() => (isMd ? (marked.parse(text, { async: false }) as string) : ""), [isMd, text]);
  const lines = text ? text.split("\n").length : 0;
  const words = useMemo(() => (text.trim() ? text.trim().split(/\s+/).length : 0), [text]);
  const [caret, setCaret] = useState({ ln: 1, col: 1 });
  const trackCaret = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart);
    const nl = before.lastIndexOf("\n");
    setCaret({ ln: before.split("\n").length, col: el.selectionStart - nl });
  };
  useEffect(() => setCaret({ ln: 1, col: 1 }), [cur]);
  const pill = PILL[status.k];
  const num = (n: number) => n.toLocaleString("es");

  const toMd = async () => {
    setMenu(false);
    const src = currentPdf || lastPdf;
    if (!src) return dlg.alert("Abre un PDF en el visor de la izquierda (o compila uno) y vuelve a intentarlo.", "No hay PDF");
    say("Convirtiendo " + src.split("/").pop() + " a Markdown…", "busy");
    const d = await safePost<{ path: string }>("/api/pdf-to-md", { path: src });
    if (!d.ok) return say(d.error || "Error", "err");
    await open(d.path, true);
  };
  const toTex = async () => {
    setMenu(false);
    if (!isMd) return;
    await save();
    say("Generando LaTeX…", "busy");
    const d = await safePost<{ path: string }>("/api/md-to-tex", { path: cur });
    if (!d.ok) return say(d.error || "Error", "err");
    await open(d.path, true);
    say("Generado " + d.path.split("/").pop(), "ok");
  };
  const regen = async () => {
    setMenu(false);
    if (!cur || !isTexExtract(cur)) return;
    if (dirty && !(await dlg.confirm("Hay cambios sin guardar en este .tex; se sustituirán por la versión nueva. ¿Continuar?", { title: "Regenerar LaTeX", okText: "Regenerar", danger: true }))) return;
    say("Regenerando…", "busy");
    const d = await safePost("/api/tex-regen", { path: cur });
    if (!d.ok) return say(d.error || "Error", "err");
    await open(cur, true);
  };
  const newFile = async () => {
    const subject = (cur || currentPdf || "Asignatura").split("/")[0];
    const name = await dlg.prompt("Nuevo archivo .tex", subject + "/nuevo.tex", "Ruta dentro de tu carpeta fuente, p. ej. Redes/apuntes.tex");
    if (!name) return;
    const d = await safePost<{ path: string }>("/api/tex-new", { path: name });
    if (!d.ok) return say(d.error || "Error", "err");
    await open(d.path, true);
  };
  const print = () => { if (target) window.open(pdfSrc(target).replace("#view=FitH", ""), "_blank"); };

  return (
    <div
      className="absolute inset-0 z-10 flex animate-[fade-in_.15s_ease-out] flex-col bg-bg pb-10"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); compile(); }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
      }}
    >
      {/* Barra superior */}
      <div className="flex min-h-14 flex-wrap items-center gap-2 border-b border-line bg-panel px-3.5 py-2.5">
        <button type="button" className={btn} onClick={onClose} title="Volver al visor">
          <ArrowLeft size={16} /> Volver
        </button>
        <span className="mx-1 hidden h-6 w-px bg-line sm:block" />

        <label className="relative flex max-w-md min-w-44 flex-1 items-center" title="Abrir otro archivo .tex / .md">
          <span className="pointer-events-none flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-surface2 px-2.5">
            <FileText size={16} className="shrink-0" />
            <span className="min-w-0 flex-1 truncate text-[13px]">
              {cur ? <b>{cur.split("/").pop()}</b> : <i className="text-muted">Ningún archivo abierto</i>}
            </span>
            {dirty && <span title="Cambios sin guardar" className="size-2 shrink-0 rounded-full bg-amber-500" />}
          </span>
          <select
            value={cur || ""}
            onChange={(e) => e.target.value && open(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          >
            <option value="">Abrir archivo…</option>
            {list.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <button type="button" className={btn + " !w-9 justify-center !px-0"} onClick={newFile} title="Nuevo .tex">
          <Plus size={16} />
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={save} disabled={!cur} title="Guardar (Ctrl+S)">
            <Save size={16} /> Guardar
          </button>
          <button type="button" className={btnPrimary} onClick={compile} disabled={isMd || !cur || compiling} title="Compilar a PDF (Ctrl+Enter)">
            <Play size={16} /> Compilar
            <kbd className="hidden rounded border border-white/40 px-1 font-mono text-[11px] opacity-90 xl:inline">Ctrl+↵</kbd>
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button type="button" className={btn} onClick={() => setMenu((m) => !m)} title="Convertir entre PDF, Markdown y LaTeX">
              <Repeat size={16} /> Convertir <ChevronDown size={14} />
            </button>
            {menu && (
              <div className="absolute top-[calc(100%+6px)] right-0 z-20 w-72 animate-[rise_.15s_var(--ease-out)] rounded-2xl border border-line bg-panel p-2 shadow-[var(--shadow-lift)]">
                <MenuItem title="PDF → Markdown" desc="Convierte el PDF abierto en el visor (o el último compilado) en un .md limpio." onClick={toMd} />
                <MenuItem title="Markdown → LaTeX" desc="Genera el .tex final desde el Markdown abierto." onClick={toTex} disabled={!isMd} />
                <MenuItem title="Regenerar con el estilo de apuntes" desc="Rehace este texto.tex desde su Markdown con la plantilla actual. La versión anterior se guarda en anterior/." onClick={regen} disabled={!isTexExtract(cur)} />
              </div>
            )}
          </div>

          <a
            className={btn + (target ? "" : " pointer-events-none opacity-45")}
            href={target ? pdfSrc(target).split("#")[0].split("?")[0] : undefined}
            download={target ? target.split("/").pop() : undefined}
            title="Descargar el PDF"
          >
            <Download size={16} /> <span className="hidden lg:inline">Descargar</span>
          </a>
          <button type="button" className={btn} onClick={print} disabled={!target} title="Abrir el PDF para imprimir">
            <Printer size={16} /> <span className="hidden lg:inline">Imprimir</span>
          </button>
        </div>
      </div>

      {/* Cuerpo */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <textarea
            ref={edRef}
            value={text}
            spellCheck={false}
            placeholder="Abre un archivo con la lista de arriba, o crea uno nuevo con +"
            onChange={(e) => onChange(e.target.value)}
            onScroll={onScroll}
            onSelect={(e) => trackCaret(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Tab") {
                e.preventDefault();
                const el = e.currentTarget;
                const { selectionStart: s, selectionEnd: en } = el;
                const next = text.slice(0, s) + "  " + text.slice(en);
                onChange(next);
                requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
              }
            }}
            style={{ fontSize: 14, lineHeight: 1.55, padding: PAD, tabSize: 2 }}
            className="min-h-0 w-full flex-1 resize-none border-0 bg-panel font-mono whitespace-pre text-fg outline-none"
          />
          {log && (
            <div className="flex max-h-[42%] flex-col border-t border-slate-800 bg-[#0b1120] text-slate-200">
              <div className="flex items-center gap-2 bg-[#111a2e] px-3 py-2 text-xs">
                <b className="text-rose-300">Error de compilación</b>
                <span className="min-w-0 flex-1 truncate text-slate-300">{log.summary}</span>
                <button type="button" onClick={() => setLog(null)} className="text-slate-400 hover:text-white">Cerrar ✕</button>
              </div>
              <pre className="m-0 overflow-auto px-3.5 py-2.5 font-mono text-xs leading-snug whitespace-pre-wrap">{log.text}</pre>
            </div>
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-line md:border-t-0 md:border-l">
          {isMd ? (
            <div className="md-body min-h-0 flex-1 overflow-auto bg-panel px-10 py-8" dangerouslySetInnerHTML={{ __html: mdHtml }} />
          ) : (
            <iframe
              title="Vista previa"
              className="min-h-0 w-full flex-1 border-0 bg-white"
              src={preview.srcDoc ? undefined : preview.src}
              srcDoc={preview.srcDoc}
            />
          )}
        </div>
      </div>

      {/* Barra de estado */}
      <div
        data-lab-footer
        className="fixed inset-x-0 bottom-0 z-40 flex h-10 items-center gap-3 border-t border-line bg-panel/85 px-4 text-xs text-muted shadow-[0_-6px_20px_-12px_rgba(15,23,42,.25)] backdrop-blur-md"
      >
        <span
          title={status.t}
          className={`inline-flex max-w-[45%] min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold ${pill.cls}`}
        >
          <pill.Icon size={13} className={`shrink-0 ${pill.spin ? "animate-spin" : ""}`} />
          <span className="truncate">{status.t}</span>
        </span>

        <button
          type="button"
          role="switch"
          aria-checked={auto}
          title="Guarda y compila solo, 2 s después de dejar de escribir"
          onClick={() => { setAuto(!auto); writeJson("labAuto", !auto); }}
          className="group inline-flex shrink-0 items-center gap-2 rounded-full px-1.5 py-1 font-medium transition hover:text-fg"
        >
          <span className={`relative h-4 w-7 rounded-full transition-colors ${auto ? "bg-accent" : "bg-strong"}`}>
            <span className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow-sm transition-transform ${auto ? "translate-x-3" : ""}`} />
          </span>
          Auto-compilar
        </button>

        <span className="flex-1" />

        {cur && (
          <span className="hidden items-center gap-3 font-mono text-[11px] tabular-nums sm:inline-flex">
            <span title="Posición del cursor">Ln {num(caret.ln)}, Col {num(caret.col)}</span>
            <span className="h-3.5 w-px bg-line" />
            <span title={`${num(lines)} líneas · ${num(words)} palabras · ${num(text.length)} caracteres`}>
              {num(lines)} líneas
              <span className="hidden lg:inline"> · {num(words)} palabras</span> · {num(text.length)} car.
            </span>
          </span>
        )}

        <span className="hidden items-center gap-3 border-l border-line pl-3 xl:inline-flex">
          <Shortcut keys={["Ctrl", "S"]} label="Guardar" />
          <Shortcut keys={["Ctrl", "↵"]} label="Compilar" />
        </span>
      </div>
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string[]; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((k) => (
        <kbd
          key={k}
          className="min-w-5 rounded border border-b-2 border-line bg-surface2 px-1 py-px text-center font-mono text-[10px] leading-4 text-fg/80"
        >
          {k}
        </kbd>
      ))}
      <span className="ml-0.5">{label}</span>
    </span>
  );
}

function msg(text: string, error = false): string {
  return `<body style="margin:0;background:transparent"><p style="font:15px system-ui,Segoe UI,Arial,sans-serif;color:${error ? "#b42318" : "#667085"};padding:24px">${text}</p></body>`;
}

function MenuItem({ title, desc, onClick, disabled }: { title: string; desc: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left transition hover:bg-accent-soft disabled:pointer-events-none disabled:opacity-45"
    >
      <b className="text-[13px]">{title}</b>
      <span className="text-xs leading-snug text-muted">{desc}</span>
    </button>
  );
}
