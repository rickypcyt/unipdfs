"use client";

import { ExternalLink, FlaskConical, FileText, PanelLeft, Power, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiOrigin, apiUrl, filesUrl, getJson, LAUNCH_URL, safeGet, safePost } from "@/lib/api";
import { extractionDir, prettyName } from "@/lib/tree";
import { pageMemory, readJson, removeKey, writeJson } from "@/lib/storage";
import type {
  ExtractStatus,
  FileEntry,
  FilesResponse,
  LatexQueue,
  RecentRoot,
  RootsResponse,
  StatsResponse,
  Tab,
  View,
} from "@/lib/types";
import { useDialogs } from "./Dialogs";
import { Home } from "./Home";
import { Lab } from "./Lab";
import { Sidebar } from "./Sidebar";

const tick = () => Date.now();
const VIEW_LABEL: Record<View, string> = { pdf: "PDF", txt: "Texto", md: "MD", tex: "LaTeX", latexpdf: "PDF LaTeX" };
const VIEW_SUFFIX: Record<View, string> = { pdf: "", txt: " · texto", md: " · Markdown", tex: " · LaTeX", latexpdf: " · PDF LaTeX" };
const ASIDE_DEFAULT = 420;
const ASIDE_MIN = 300;

export default function App() {
  const dlg = useDialogs();

  const [files, setFiles] = useState<FileEntry[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [configured, setConfigured] = useState(true);
  const [root, setRoot] = useState("");
  const [recent, setRecent] = useState<RecentRoot[]>([]);
  const [apiOk, setApiOk] = useState(true);
  const [notice, setNotice] = useState("");

  const [home, setHome] = useState(true);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [current, setCurrent] = useState<{ path: string; view: View } | null>(null);
  const [viewer, setViewer] = useState<{ src: string; title: string; href: string } | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [asideW, setAsideW] = useState(ASIDE_DEFAULT);
  const [resizing, setResizing] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [labReq, setLabReq] = useState<{ path: string; nonce: number } | null>(null);
  const [extract, setExtract] = useState<ExtractStatus | null>(null);
  const [queue, setQueue] = useState<LatexQueue | null>(null);
  const [retrying, setRetrying] = useState<Set<string>>(new Set());

  const filesRef = useRef<FileEntry[]>([]);
  const currentRef = useRef(current);
  useEffect(() => {
    filesRef.current = files;
    currentRef.current = current;
  });
  const wasRunning = useRef(false);

  // ---------- carga inicial de preferencias ----------
  useEffect(() => {
    setCollapsed(new Set(readJson<string[]>("collapsed", [])));
    setTabs(readJson<Tab[]>("tabs", []).filter((t) => t && t.path && t.name));
    const w = Number(readJson<number>("asideWidth", 0));
    if (w >= ASIDE_MIN) setAsideW(w);
  }, []);

  const saveTabs = (next: Tab[]) => { setTabs(next); writeJson("tabs", next); };

  // ---------- datos del servidor ----------
  const loadFiles = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/files"), { cache: "no-store" });
      if (!res.ok) throw new Error("API no disponible");
      const d = (await res.json()) as FilesResponse;
      setFiles(d.files || []);
      setFolders(d.folders || d.subjects || []);
      setConfigured(d.configured !== false);
      setRoot(d.root || "");
      setApiOk(true);
      setNotice("");
    } catch {
      setApiOk(false);
      setNotice("No se puede conectar con el servidor Python. Pulsa «Arrancar backend» (o ejecuta bun run dev).");
    }
  }, []);

  const refreshRoots = useCallback(async () => {
    const d = await safeGet<RootsResponse>("/api/roots");
    if (d.ok) { setRecent(d.recent || []); }
    return d;
  }, []);

  useEffect(() => { loadFiles(); refreshRoots(); }, [loadFiles, refreshRoots]);

  // Sin backend: se reintenta solo, así al pulsar «Arrancar backend» la app se conecta sin recargar
  const [launching, setLaunching] = useState(false);
  useEffect(() => {
    if (apiOk) { setLaunching(false); return; }
    const id = setInterval(() => { loadFiles(); refreshRoots(); }, 2000);
    return () => clearInterval(id);
  }, [apiOk, loadFiles, refreshRoots]);

  // Cambios hechos fuera de la app (Explorador de Windows, etc.)
  const lastSig = useRef<string | null>(null);
  useEffect(() => {
    const watch = async () => {
      if (document.hidden) return;
      try {
        const { sig } = await getJson<{ sig: string }>("/api/signature");
        if (lastSig.current !== null && sig !== lastSig.current) await loadFiles();
        lastSig.current = sig;
      } catch { /* servidor no disponible */ }
    };
    const id = setInterval(watch, 2000);
    document.addEventListener("visibilitychange", watch);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", watch); };
  }, [loadFiles]);

  // Progreso de la extracción automática
  useEffect(() => {
    if (!apiOk) return;
    const watch = async () => {
      if (document.hidden) return;
      try {
        const s = await getJson<ExtractStatus>("/api/extract-status");
        setExtract(s);
        if (wasRunning.current && !s.running) loadFiles();
        wasRunning.current = s.running;
      } catch { /* servidor no disponible */ }
    };
    const id = setInterval(watch, 1500);
    return () => clearInterval(id);
  }, [apiOk, loadFiles]);

  // Cola de compilación de LaTeX (segundo plano): al terminar se refresca la lista para ver los PDF nuevos
  const wasCompiling = useRef(false);
  useEffect(() => {
    if (!apiOk) return;
    const watch = async () => {
      if (document.hidden) return;
      try {
        const q = await getJson<LatexQueue>("/api/latex-queue");
        if (!q.ok) return;
        setQueue(q);
        if (wasCompiling.current && !q.running) loadFiles();
        wasCompiling.current = q.running;
      } catch { /* servidor no disponible */ }
    };
    watch();
    const id = setInterval(watch, 1500);
    return () => clearInterval(id);
  }, [apiOk, loadFiles]);

  // Aviso si el servidor en marcha es más antiguo que el código en disco
  useEffect(() => {
    (async () => {
      try {
        const v = await getJson<{ started: string; current: string }>("/api/version");
        if (v && v.started !== v.current) setNotice("El servidor en marcha es una versión antigua. Ciérralo, vuelve a ejecutarlo y recarga.");
      } catch { /* sin servidor */ }
    })();
  }, []);

  // Las vistas Texto y Markdown (iframe) avisan de la página que tienen arriba
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const c = currentRef.current;
      if (e.origin === apiOrigin() && e.data && e.data.pdf2latexPage && c) pageMemory.set(c.path, e.data.pdf2latexPage);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // ---------- carpetas (pantalla de inicio) ----------
  const resetWorkspace = () => {
    setCurrent(null);
    setViewer(null);
    setLabOpen(false);
    saveTabs([]);
  };

  const enterFolder = async (path: string) => {
    const r = await safePost<RootsResponse>("/api/root-set", { path });
    if (!r.ok) { dlg.alert(r.error || "No se pudo abrir la carpeta", "No se pudo abrir la carpeta"); return refreshRoots(); }
    resetWorkspace();
    setRecent(r.recent || []);
    await loadFiles();
    setHome(false);
  };

  const forgetFolder = async (path: string) => {
    if (!(await dlg.confirm("¿Quitar esta carpeta de la lista? No se borra nada del disco.", { title: "Olvidar carpeta", okText: "Olvidar", danger: true }))) return;
    const r = await safePost<RootsResponse>("/api/root-forget", { path });
    if (r.ok) setRecent(r.recent || []);
  };

  const addFolder = async () => {
    setPicking(true);
    const r = await safePost<{ chosen?: boolean }>("/api/pick-folder");
    setPicking(false);
    if (!r.ok) return void dlg.alert(r.error || "No se pudo elegir la carpeta", "No se pudo elegir la carpeta");
    if (r.chosen) {
      resetWorkspace();
      await Promise.all([loadFiles(), refreshRoots()]);
      setHome(false);
    }
  };

  // ---------- abrir vistas ----------
  const setView = (file: FileEntry, view: View, src: string, href?: string) => {
    setViewer({ src, title: file.name + VIEW_SUFFIX[view], href: href ?? src });
  };

  const noteTab = (file: FileEntry, view: View) => {
    const found = tabs.find((t) => t.path === file.path);
    const next = found
      ? tabs.map((t) => (t.path === file.path ? { ...t, view, name: file.name } : t))
      : [...tabs, { path: file.path, name: file.name, view }];
    saveTabs(next);
  };

  const openView = async (file: FileEntry, view: View) => {
    if (file.kind !== "pdf") {
      setCurrent({ path: file.path, view: "tex" });
      setLabReq({ path: file.path, nonce: tick() });
      setLabOpen(true);
      return;
    }
    if (view !== "pdf" && view !== "latexpdf" && !apiOk) {
      return void dlg.alert("Para ver texto, Markdown o LaTeX el servidor Python tiene que estar en marcha.");
    }
    if (view !== "tex") setLabOpen(false);
    setCurrent({ path: file.path, view });
    noteTab(file, view);
    const page = pageMemory.get(file.path);

    if (view === "pdf") {
      const u = filesUrl(file.path) + "#page=" + page;
      return setView(file, view, u);
    }
    if (view === "latexpdf") {
      if (!file.latexPdf) return;
      const u = filesUrl(file.latexPdf) + "?v=" + tick() + "#page=" + pageMemory.get(file.path);
      return setView(file, view, u);
    }
    if (view === "md") {
      const u = apiUrl("/api/preview?path=" + encodeURIComponent(file.path) + "&page=" + page);
      return setView(file, view, u);
    }
    if (view === "txt") {
      const u = apiUrl("/api/view?kind=txt&path=" + encodeURIComponent(file.path) + "&page=" + page);
      return setView(file, view, u);
    }
    // LaTeX: se abre en el Taller para editarlo y compilarlo
    setViewer((v) => (v ? { ...v, title: file.name + VIEW_SUFFIX.tex } : { src: "about:blank", title: file.name + VIEW_SUFFIX.tex, href: "#" }));
    const r = await safeGet<{ ok: boolean; error?: string }>("/api/extract?path=" + encodeURIComponent(file.path));
    if (!r.ok) return void dlg.alert(r.error || "No se pudo preparar el LaTeX", "LaTeX");
    setLabReq({ path: extractionDir(file) + "/texto.tex", nonce: tick() });
    setLabOpen(true);
  };

  const activateTab = (t: Tab) => {
    const file = filesRef.current.find((f) => f.path === t.path);
    if (!file) return void dlg.alert("Este archivo no está en la carpeta cargada ahora.", "Pestaña");
    const attached = filesRef.current.find((f) => f.path === t.path);
    const view = t.view === "latexpdf" && !hasLatexPdf(attached) ? "pdf" : t.view;
    openView({ ...file, latexPdf: latexPdfOf(file, filesRef.current) }, view);
  };

  const closeTab = (path: string) => {
    const i = tabs.findIndex((t) => t.path === path);
    if (i < 0) return;
    const next = tabs.filter((t) => t.path !== path);
    saveTabs(next);
    if (current?.path === path) {
      const to = next[Math.min(i, next.length - 1)];
      if (to) {
        const f = filesRef.current.find((x) => x.path === to.path);
        if (f) { openView({ ...f, latexPdf: latexPdfOf(f, filesRef.current) }, to.view); return; }
      }
      setCurrent(null);
      setViewer(null);
      setLabOpen(false);
    }
  };

  // ---------- acciones sobre archivos ----------
  const renameFile = async (file: FileEntry, newName: string) => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    const d = await safePost<{ path: string; name: string }>("/api/rename", { path: file.path, newName });
    if (!d.ok) return void dlg.alert(d.error || "No se pudo renombrar", "Error al renombrar");
    if (current?.path === file.path) {
      pageMemory.move(file.path, d.path);
      saveTabs(tabs.filter((t) => t.path !== file.path));
      setCurrent({ path: d.path, view: "pdf" });
      const u = filesUrl(d.path) + "#page=" + pageMemory.get(d.path);
      setViewer({ src: u, title: d.name, href: u });
    }
    await loadFiles();
  };

  const extractFile = async (file: FileEntry) => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    const d = await safeGet<{ folder: string; images: number }>("/api/extract?force=1&path=" + encodeURIComponent(file.path));
    if (!d.ok) return void dlg.alert(d.error || "No se pudo extraer", "Error al extraer");
    dlg.toast(`Extracción rehecha en ${d.folder} (${d.images} imágenes)`);
    loadFiles();
  };

  const retryExtract = async (path: string) => {
    setRetrying((s) => new Set(s).add(path));
    const r = await safeGet("/api/extract?force=1&path=" + encodeURIComponent(path));
    setRetrying((s) => { const n = new Set(s); n.delete(path); return n; });
    if (r.ok) { dlg.toast("Extracción rehecha: " + path.split("/").pop()); loadFiles(); }
    else dlg.alert(r.error || "Error", "No se pudo extraer " + path.split("/").pop());
  };

  const showStats = async (file: FileEntry) => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    dlg.toast("Contando…");
    const r = await safeGet<StatsResponse>("/api/stats?path=" + encodeURIComponent(file.path));
    if (!r.ok) return void dlg.alert(r.error || "No se pudo contar", "Contar caracteres");
    const fmt = (n?: number) => (n === undefined ? "—" : n.toLocaleString("es"));
    dlg.show(
      "Caracteres · " + prettyName(file.name),
      <div>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-[11px] font-bold text-muted">
              {["", "Caracteres", "Sin espacios", "Letras y dígitos", "Palabras", "Líneas", "Conservado"].map((h, i) => (
                <th key={h + i} className={`px-2 py-1.5 whitespace-nowrap ${i ? "text-right" : "text-left"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.key} className={`border-t border-line tabular-nums ${row.key === "pdf" ? "bg-surface2" : ""}`}>
                <td className="px-2 py-2 font-semibold">{row.label}</td>
                {row.blocked ? (
                  <td colSpan={6} className="px-2 py-2 text-right text-muted">bloqueado por el antivirus</td>
                ) : (
                  [row.chars, row.nospace, row.alnum, row.words, row.lines].map((n, i) => (
                    <td key={i} className="px-2 py-2 text-right whitespace-nowrap">{fmt(n)}</td>
                  )).concat(<td key="k" className="px-2 py-2 text-right whitespace-nowrap">{row.kept === undefined ? "" : row.kept + " %"}</td>)
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          {r.pages} páginas{r.flagged ? ` · ${r.flagged} se muestran como imagen (texto ilegible u omitido), por eso no cuentan como texto` : ""}.
          «Letras y dígitos» no cuenta las marcas de formato de Markdown y LaTeX. Es menor que el original porque se quitan pies de página repetidos, diapositivas duplicadas y texto roto.
        </p>
      </div>,
    );
  };

  // ---------- compilar LaTeX en segundo plano ----------
  const sendQueue = async (body: object, announce?: (q: LatexQueue) => string | null) => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    const q = await safePost<LatexQueue>("/api/latex-queue", body);
    if (!q.ok) return void dlg.alert(q.error || "No se pudo encolar", "Compilar LaTeX");
    setQueue(q);
    wasCompiling.current = q.running;
    const msg = announce?.(q);
    if (msg) dlg.toast(msg);
  };

  const compileOne = (file: FileEntry) =>
    sendQueue({ paths: [file.path], force: true }, (q) => (q.running ? `En cola: ${prettyName(file.name)}` : null));

  const compileFolder = (path: string) =>
    sendQueue({ all: true, folder: path }, (q) =>
      q.running ? `Compilando el LaTeX de «${path.split("/").pop()}» en segundo plano (${q.total} PDF)` : "El LaTeX de esa carpeta ya está al día",
    );

  const compileAll = async () => {
    const ok = await dlg.confirm(
      "Se compilará en segundo plano el LaTeX de todos los PDF que no lo tengan al día, de uno en uno. Puedes seguir trabajando mientras tanto. La primera vez puede tardar porque se descargan paquetes.",
      { title: "Compilar todo el LaTeX", okText: "Compilar" },
    );
    if (!ok) return;
    await sendQueue({ all: true }, (q) => (q.running ? `Compilando ${q.total} LaTeX en segundo plano` : "Todo el LaTeX ya está al día"));
  };

  const cancelQueue = async () => {
    const q = await safePost<LatexQueue>("/api/latex-queue-cancel");
    if (q.ok) setQueue(q);
  };

  const dismissLatex = async (path?: string) => {
    const q = await safePost<LatexQueue>("/api/latex-queue-dismiss", path ? { path } : {});
    if (q.ok) setQueue(q);
  };

  const retryLatex = (path: string) => sendQueue({ paths: [path], force: true });

  const openTexOf = (pdfPath: string) => {
    const item = queue?.items[pdfPath];
    if (!item?.tex) return;
    setCurrent(null);
    setLabReq({ path: item.tex, nonce: tick() });
    setLabOpen(true);
  };

  const newSubject = async () => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    const name = await dlg.prompt("Nueva asignatura", "", "Se creará una carpeta con este nombre dentro de tu carpeta fuente.");
    if (!name) return;
    const r = await safePost("/api/subject-new", { name });
    if (!r.ok) return void dlg.alert(r.error || "Error");
    loadFiles();
  };

  const zipLatex = async () => {
    if (!apiOk) return void dlg.alert("El servidor Python no está en marcha.");
    const r = await safeGet<{ count: number }>("/api/latex-pdfs");
    if (!r.ok) return void dlg.alert("No se pudo consultar el servidor.", "ZIP de LaTeX");
    if (!r.count) return void dlg.alert("Todavía no hay PDF generados desde LaTeX. Abre el LaTeX de un PDF (botón LaTeX de su tarjeta) para compilarlo y vuelve a intentarlo.", "ZIP de LaTeX");
    dlg.toast(`Creando el ZIP con ${r.count} PDF…`);
    const z = await safeGet<{ name: string }>("/api/zip-latex?save=1");
    if (!z.ok) return void dlg.alert(z.error || "No se pudo crear el ZIP.", "ZIP de LaTeX");
    dlg.toast(`ZIP guardado en tu carpeta: ${z.name}`);
  };

  const toggleFolder = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      writeJson("collapsed", [...next]);
      return next;
    });
  };

  const collapseAll = (keys: string[]) => {
    setCollapsed((prev) => {
      const anyOpen = keys.some((k) => !prev.has(k));
      const next = new Set<string>(anyOpen ? keys : []);
      writeJson("collapsed", [...next]);
      return next;
    });
  };

  // ---------- redimensionar la barra lateral ----------
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    setResizing(true);
    let last = asideW;
    const move = (ev: PointerEvent) => {
      last = Math.round(Math.min(Math.max(ev.clientX, ASIDE_MIN), window.innerWidth * 0.7));
      setAsideW(last);
    };
    const stop = () => {
      setResizing(false);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", stop);
      writeJson("asideWidth", last);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", stop);
  };

  const failed = useMemo(() => new Set(Object.keys(extract?.errors || {})), [extract]);
  const fileExists = (path: string) => files.some((f) => f.path === path);

  const actions = {
    collapsed,
    currentPath: current?.path ?? null,
    currentView: current?.view ?? null,
    failed,
    latex: queue?.items ?? {},
    onCompile: compileOne,
    onCompileFolder: compileFolder,
    onOpenTex: openTexOf,
    onToggle: toggleFolder,
    onOpen: openView,
    onRename: renameFile,
    onExtract: extractFile,
    onStats: showStats,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden md:flex-row" style={{ cursor: resizing ? "col-resize" : undefined, userSelect: resizing ? "none" : undefined }}>
      {!apiOk && (
        <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-300/60 bg-panel px-4 py-3 text-[13px] shadow-lg">
          <span className="text-warn">
            {launching ? "Arrancando el backend… (la primera vez puede tardar unos minutos)" : "El backend Python no está en marcha."}
          </span>
          <a
            href={LAUNCH_URL}
            onClick={() => setLaunching(true)}
            title="Abre una terminal con el backend en este PC (requiere haber ejecutado scripts/protocolo.ps1 una vez)"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-accent bg-accent px-3.5 font-semibold whitespace-nowrap text-white shadow-md shadow-accent/30 transition hover:bg-accent-hover dark:text-slate-900"
          >
            <Power className="size-4" /> Arrancar backend
          </a>
        </div>
      )}

      {home && (
        <Home recent={recent} current={root} busy={picking} onEnter={enterFolder} onForget={forgetFolder} onAdd={addFolder} />
      )}

      {panelOpen && (
        <>
          <aside
            className="max-h-[42vh] shrink-0 border-b border-line bg-panel md:max-h-none md:h-full md:border-r md:border-b-0 md:[width:var(--aside-w)]"
            style={{ "--aside-w": asideW + "px" } as React.CSSProperties}
          >
            <Sidebar
              root={root}
              configured={configured}
              files={files}
              folders={folders}
              query={query}
              setQuery={setQuery}
              actions={actions}
              extract={extract}
              notice={notice}
              onHome={() => { refreshRoots(); setHome(true); }}
              onNewSubject={newSubject}
              onZip={zipLatex}
              onCollapseAll={collapseAll}
              onRetry={retryExtract}
              retrying={retrying}
              queue={queue}
              onCompileAll={compileAll}
              onCancelQueue={cancelQueue}
              onDismissLatex={dismissLatex}
              onRetryLatex={retryLatex}
            />
          </aside>
          <div
            role="separator"
            aria-orientation="vertical"
            title="Arrastra para cambiar el ancho (doble clic: restablecer)"
            onPointerDown={startResize}
            onDoubleClick={() => { setAsideW(ASIDE_DEFAULT); removeKey("asideWidth"); }}
            className="group relative -ml-[3px] hidden w-1.5 shrink-0 cursor-col-resize md:block"
          >
            <span className={`absolute inset-y-0 left-0.5 right-0.5 rounded transition-colors ${resizing ? "bg-accent" : "group-hover:bg-accent"}`} />
          </div>
        </>
      )}

      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-bg">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-panel px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setPanelOpen((o) => !o)}
              aria-expanded={panelOpen}
              title="Mostrar u ocultar la lista de archivos"
              className="flex shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[13px] font-semibold shadow-card transition hover:border-accent hover:bg-accent-soft hover:text-accent"
            >
              <PanelLeft size={16} /> Archivos
            </button>
            <button
              type="button"
              onClick={() => { setLabReq(null); setLabOpen(true); }}
              className="flex shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-[13px] font-semibold shadow-card transition hover:border-accent hover:bg-accent-soft hover:text-accent"
            >
              <FlaskConical size={16} /> Taller LaTeX
            </button>
            <div className="min-w-0 truncate text-sm font-semibold" title={viewer?.title}>
              {viewer?.title ?? "Selecciona un archivo de la lista"}
            </div>
          </div>
          {viewer && viewer.href !== "#" && (
            <a
              href={viewer.href}
              target="_blank"
              rel="noopener"
              className="flex shrink-0 items-center gap-1.5 rounded-lg bg-accent-soft px-3 py-2 text-[13px] font-semibold text-accent transition hover:brightness-95"
            >
              <ExternalLink size={14} /> <span className="hidden sm:inline">Abrir en pestaña nueva</span>
            </a>
          )}
        </div>

        {tabs.length > 0 && (
          <div role="tablist" className="flex shrink-0 items-end gap-1 overflow-x-auto border-b border-line bg-panel px-3 pt-2">
            {tabs.map((t) => {
              const on = t.path === current?.path;
              const gone = !fileExists(t.path);
              return (
                <div
                  key={t.path}
                  role="tab"
                  aria-selected={on}
                  title={t.path}
                  onClick={() => activateTab(t)}
                  onAuxClick={(e) => e.button === 1 && closeTab(t.path)}
                  className={`flex max-w-60 cursor-pointer items-center gap-1.5 rounded-t-xl border border-b-0 py-2 pr-2 pl-3.5 text-[13px] whitespace-nowrap select-none ${
                    on ? "border-line bg-bg font-semibold text-fg" : "border-transparent text-muted hover:bg-surface2 hover:text-fg"
                  } ${gone ? "opacity-55" : ""}`}
                >
                  <span className="truncate">{prettyName(t.name)}</span>
                  <span className="text-[11px] font-bold text-accent">{VIEW_LABEL[t.view]}</span>
                  <button
                    type="button"
                    title="Cerrar pestaña"
                    onClick={(e) => { e.stopPropagation(); closeTab(t.path); }}
                    className="grid size-5 place-items-center rounded-md text-muted transition hover:bg-rose-500/15 hover:text-danger"
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          {viewer && viewer.src !== "about:blank" ? (
            <iframe name="pdfViewer" title="Visor" src={viewer.src} className={`size-full border-0 bg-white ${resizing ? "pointer-events-none" : ""}`} />
          ) : (
            <EmptyState />
          )}
          {labOpen && (
            <Lab
              request={labReq}
              currentPdf={current && files.find((f) => f.path === current.path)?.kind === "pdf" ? current.path : null}
              onClose={() => setLabOpen(false)}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function hasLatexPdf(f: FileEntry | undefined) {
  return !!f;
}

function latexPdfOf(file: FileEntry, all: FileEntry[]): string | undefined {
  const gen = all.find((f) => f.path === file.path.replace(/\.pdf$/i, "") + " VersionLatex.pdf");
  return file.kind === "pdf" && !file.generated && gen ? gen.path : undefined;
}

function EmptyState() {
  return (
    <div className="grid size-full place-items-center p-6 text-center">
      <div className="max-w-sm animate-[rise_.3s_var(--ease-out)]">
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-2xl bg-accent-soft text-accent">
          <FileText size={30} />
        </div>
        <h2 className="mb-1 text-lg font-bold tracking-tight">Elige un archivo</h2>
        <p className="text-sm leading-relaxed text-muted">
          Abre un PDF de la lista para verlo, o pasa a su texto, Markdown y LaTeX desde su tarjeta.
        </p>
      </div>
    </div>
  );
}
