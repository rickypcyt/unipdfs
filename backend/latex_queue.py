"""Cola de compilación de LaTeX en segundo plano.

Permite compilar el LaTeX de uno o varios PDF sin abrir el Taller: se encolan PDF (de uno en uno, una carpeta
entera o todos) y un hilo los va procesando. Cada trabajo se asegura de que la extracción esté al día, compila
`texto.tex` con Tectonic y publica el resultado junto al PDF original ("<nombre> VersionLatex.pdf").

Por defecto se compila de uno en uno (Tectonic descarga paquetes la primera vez y varios procesos a la vez
pelearían por la caché). Con la variable de entorno APUNTES_LATEX_WORKERS se pueden compilar varios a la vez.
"""
import os
import threading
from collections import deque
from pathlib import Path

import config
import extractor
import latex_api

WORKERS = max(1, int(os.environ.get("APUNTES_LATEX_WORKERS", "1") or 1))

_cv = threading.Condition()
_queue = deque()      # rutas relativas (a la carpeta fuente) de los PDF pendientes
_running = set()      # rutas que se están compilando ahora mismo
_items = {}           # ruta -> {"state": queued|running|done|skipped|error, "error", "log", "tex"}
_stats = {"total": 0, "done": 0}
_root = None          # carpeta fuente a la que pertenece la cola
_started = False


def _summary(log):
    """Primera línea útil de un registro de compilación de LaTeX."""
    lines = (log or "").splitlines()
    for i, ln in enumerate(lines):
        if ln.startswith("!"):
            return " ".join(lines[i:i + 2])[:200]
    for ln in lines:
        if "error" in ln.lower():
            return ln[:200]
    tail = [ln for ln in lines if ln.strip()]
    return (tail[-1] if tail else "Error de compilación")[:200]


def _idle():
    return not _queue and not _running


def _reset_if_root_changed(base):
    global _root
    if _root != str(base):
        _queue.clear()
        _items.clear()
        _stats.update(total=0, done=0)
        _root = str(base)


def _ok_pdf(base, rel):
    pdf = (base / rel).resolve()
    pdf.relative_to(base)  # ValueError si se sale de la carpeta fuente
    return pdf.is_file() and pdf.suffix.lower() == ".pdf" and not extractor.is_generated(pdf)


def _is_current(pdf):
    """¿El LaTeX de este PDF ya está compilado y al día?"""
    tex = extractor.output_dir(pdf) / "texto.tex"
    if not tex.is_file():
        return False
    try:
        base = config.root()
        state = latex_api.pdf_state(tex.relative_to(base).as_posix())
    except Exception:
        return False
    return bool(state.get("exists")) and not state.get("stale")


def enqueue(rels, force=False):
    """Añade PDF a la cola. Devuelve cuántos se añadieron realmente."""
    base = config.root()
    if base is None:
        raise RuntimeError("Elige primero la carpeta de asignaturas")
    added = 0
    with _cv:
        _reset_if_root_changed(base)
        if _idle():
            _stats.update(total=0, done=0)
            for k in [k for k, v in _items.items() if v["state"] != "error"]:
                del _items[k]
        for rel in rels:
            rel = str(rel).strip()
            try:
                if not rel or not _ok_pdf(base, rel):
                    continue
            except (ValueError, OSError):
                continue
            if rel in _queue or rel in _running:
                continue
            _items[rel] = {"state": "queued", "force": bool(force)}
            _queue.append(rel)
            added += 1
        _stats["total"] += added
        if added:
            _cv.notify_all()
    return added


def enqueue_all(force=False, folder=""):
    """Encola todos los PDF cuyo LaTeX no esté al día (o todos con force=True), opcionalmente solo los de una carpeta."""
    base = config.root()
    if base is None:
        raise RuntimeError("Elige primero la carpeta de asignaturas")
    prefix = folder.strip("/")
    rels = []
    for pdf in extractor.iter_pdfs(base):
        rel = pdf.relative_to(base).as_posix()
        if prefix and not (rel == prefix or rel.startswith(prefix + "/")):
            continue
        if force or not _is_current(pdf):
            rels.append(rel)
    return enqueue(rels, force=force)


def cancel():
    """Quita de la cola lo que no ha empezado (lo que ya se está compilando termina)."""
    with _cv:
        dropped = len(_queue)
        for rel in _queue:
            _items.pop(rel, None)
        _queue.clear()
        _stats["total"] = max(0, _stats["total"] - dropped)
    return dropped


def dismiss(rel=None):
    """Olvida los errores mostrados (uno o todos)."""
    with _cv:
        for k in [k for k, v in _items.items() if v["state"] == "error" and (rel is None or k == rel)]:
            del _items[k]


def status():
    with _cv:
        items = {k: {kk: vv for kk, vv in v.items() if kk != "force"} for k, v in _items.items()}
        return {
            "ok": True,
            "running": not _idle(),
            "queued": len(_queue),
            "total": _stats["total"],
            "done": _stats["done"],
            "current": sorted(_running),
            "workers": WORKERS,
            "items": items,
        }


def _compile_one(base, rel, force):
    """Deja compilado el LaTeX de un PDF. Devuelve 'compilado' o 'al día'; lanza un error si algo falla."""
    pdf = (base / rel).resolve()
    try:
        out = extractor.ensure(pdf)[0]
    except extractor.BlockedError:
        out = extractor.output_dir(pdf)
        if not (out / "texto.md").exists():
            raise
    tex = out / "texto.tex"
    if not tex.exists():
        extractor.fill_tex(out)
    if not tex.exists():
        raise RuntimeError("No hay texto.tex: la extracción de este PDF no ha generado el LaTeX")
    tex_rel = tex.relative_to(base).as_posix()
    if not force:
        state = latex_api.pdf_state(tex_rel)
        if state.get("exists") and not state.get("stale"):
            return "al día", tex_rel
    result = latex_api.compile_tex(tex_rel)
    if not result.get("ok"):
        raise _CompileFailed(_summary(result.get("log")), result.get("log") or "", tex_rel)
    return "compilado", tex_rel


class _CompileFailed(RuntimeError):
    def __init__(self, summary, log, tex):
        super().__init__(summary)
        self.log = log
        self.tex = tex


def _worker():
    while True:
        with _cv:
            while not _queue:
                _cv.wait()
            rel = _queue.popleft()
            item = _items.get(rel, {})
            force = bool(item.get("force"))
            _running.add(rel)
            _items[rel] = {"state": "running", "force": force}
            root_at_start = _root
        entry = {}
        try:
            base = Path(root_at_start) if root_at_start else None
            if base is None or config.root() != base:
                raise RuntimeError("Se cambió de carpeta mientras estaba en cola")
            what, tex_rel = _compile_one(base, rel, force)
            entry = {"state": "done" if what == "compilado" else "skipped", "tex": tex_rel}
        except _CompileFailed as exc:
            entry = {"state": "error", "error": str(exc), "log": exc.log[-6000:], "tex": exc.tex}
        except Exception as exc:
            entry = {"state": "error", "error": str(exc) or exc.__class__.__name__}
        with _cv:
            _running.discard(rel)
            if _root == root_at_start:
                _items[rel] = entry
                _stats["done"] += 1


def start():
    global _started
    if _started:
        return
    _started = True
    for n in range(WORKERS):
        threading.Thread(target=_worker, name=f"latex-{n}", daemon=True).start()
