"""Carpeta fuente elegida por el usuario (contiene las asignaturas; cada una, su temario)."""
import json
import os
import subprocess
import sys
from pathlib import Path

CONFIG = Path(__file__).resolve().parent / "config.json"

# El PDF compilado desde LaTeX se publica en el tema como "<nombre del PDF original> VersionLatex.pdf"
LATEX_SUFFIX = " VersionLatex"

_PICKER = (
    "import tkinter as tk\n"
    "from tkinter import filedialog\n"
    "r = tk.Tk(); r.withdraw(); r.attributes('-topmost', True)\n"
    "print(filedialog.askdirectory(title='Elige la carpeta que contiene tus asignaturas', mustexist=True))\n"
)


# Orígenes que pueden usar la API desde el navegador (CORS). La interfaz local siempre;
# la web publicada (Vercel) se añade con scripts/protocolo.ps1 -Origin https://... o APUNTES_ORIGINS.
_LOCAL_ORIGINS = {"http://localhost:3100", "http://127.0.0.1:3100", "http://localhost:3000", "http://127.0.0.1:3000"}


def allowed_origins():
    extra = {o.strip().rstrip("/") for o in os.environ.get("APUNTES_ORIGINS", "").split(",") if o.strip()}
    saved = {str(o).rstrip("/") for o in _load().get("origins", []) if o}
    return _LOCAL_ORIGINS | extra | saved


def _load():
    try:
        data = json.loads(CONFIG.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save(data):
    CONFIG.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def root():
    """Devuelve la carpeta fuente o None si aún no se ha elegido / ya no existe."""
    try:
        p = Path(_load().get("root", ""))
    except Exception:
        return None
    return p.resolve() if p.is_dir() else None


def recent():
    """Carpetas recordadas (la más reciente primero), con su nombre y si siguen existiendo."""
    out = []
    for s in _load().get("recent", []):
        p = Path(s)
        out.append({"path": str(p), "name": p.name or str(p), "exists": p.is_dir()})
    return out


def set_root(path):
    p = Path(path).resolve()
    if not p.is_dir():
        raise ValueError("La carpeta no existe")
    data = _load()
    data["root"] = str(p)
    # se recuerda para poder volver a ella sin buscarla otra vez (máx. 12)
    data["recent"] = [str(p)] + [s for s in data.get("recent", []) if s != str(p)][:11]
    _save(data)
    return p


def forget(path):
    """Quita una carpeta de la lista de recordadas (no borra nada del disco)."""
    data = _load()
    data["recent"] = [s for s in data.get("recent", []) if s != str(path)]
    _save(data)


def pick_folder():
    """Abre el selector de carpetas del sistema (Explorador en Windows). '' si se cancela."""
    r = subprocess.run([sys.executable, "-c", _PICKER], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise RuntimeError("No se pudo abrir el selector de carpetas (¿falta tkinter?)")
    return r.stdout.strip()
