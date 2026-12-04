// Arranca TODO con un solo comando: el backend Python (API) y la interfaz Next.js.
//   bun run dev     -> desarrollo (recarga en caliente)
//   bun run start   -> producción (compila la interfaz si hace falta)
//   node scripts/run.mjs backend -> solo el backend (lo usa el botón «Arrancar backend» de la web en Vercel)
//
// Variables opcionales: APUNTES_PORT (backend, 8000), APUNTES_WEB_PORT (interfaz, 3100),
// APUNTES_LATEX_WORKERS (compilaciones LaTeX a la vez, 1).
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKEND = path.join(ROOT, "backend");
const mode = ["start", "backend"].includes(process.argv[2]) ? process.argv[2] : "dev";
const API_PORT = Number(process.env.APUNTES_PORT || 8000);
const WEB_PORT = Number(process.env.APUNTES_WEB_PORT || 3100);
const isWin = process.platform === "win32";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");

const log = (tag, msg) => console.log(`\x1b[2m[${tag}]\x1b[0m ${msg}`);

function findPython() {
  const candidates = isWin ? [["py", "-3"], ["python"], ["python3"]] : [["python3"], ["python"]];
  for (const [cmd, ...pre] of candidates) {
    const r = spawnSync(cmd, [...pre, "--version"], { stdio: "ignore" });
    if (r.status === 0) return { cmd, pre };
  }
  return null;
}

const portOpen = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ host: "127.0.0.1", port });
    s.once("connect", () => { s.destroy(); resolve(true); });
    s.once("error", () => resolve(false));
  });

const children = [];
let stopping = false;

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach(killTree);
  process.exit(code);
}

function pipeLines(child, tag) {
  for (const stream of [child.stdout, child.stderr]) {
    if (stream) readline.createInterface({ input: stream }).on("line", (l) => log(tag, l));
  }
}

function runSync(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: ROOT, ...opts });
  if (r.status !== 0) {
    console.error(`\nFalló: ${cmd} ${args.join(" ")}`);
    process.exit(r.status ?? 1);
  }
}

async function startBackend() {
  if (await portOpen(API_PORT)) {
    log("backend", `ya hay un servidor en el puerto ${API_PORT}: se reutiliza`);
    return;
  }
  const py = findPython();
  if (!py) {
    console.error("No se encontró Python 3. Instálalo desde https://www.python.org y vuelve a intentarlo.");
    process.exit(1);
  }
  // Primera vez: PyMuPDF y Tectonic (con sus paquetes LaTeX)
  const hasPymupdf = spawnSync(py.cmd, [...py.pre, "-c", "import pymupdf"], { stdio: "ignore" }).status === 0;
  const tectonic = path.join(BACKEND, "_herramientas", "tectonic", isWin ? "tectonic.exe" : "tectonic");
  if (!hasPymupdf || !existsSync(tectonic)) {
    log("backend", "primera vez: instalando PyMuPDF y Tectonic (necesita internet)…");
    runSync(py.cmd, [...py.pre, path.join(BACKEND, "setup.py")]);
  }
  const child = spawn(py.cmd, [...py.pre, "-u", "servidor.py"], {
    cwd: BACKEND,
    env: { ...process.env, APUNTES_PORT: String(API_PORT), PYTHONIOENCODING: "utf-8" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  pipeLines(child, "backend");
  child.on("exit", (code) => {
    if (!stopping) {
      console.error(`\nEl backend Python se detuvo (código ${code}). Se cierra todo.`);
      shutdown(code || 1);
    }
  });
  for (let i = 0; i < 60 && !(await portOpen(API_PORT)); i++) await new Promise((r) => setTimeout(r, 250));
}

function startWeb() {
  if (!existsSync(NEXT_BIN)) {
    console.error("Faltan las dependencias de la interfaz. Ejecuta primero: bun install");
    process.exit(1);
  }
  const env = { ...process.env, APUNTES_BACKEND: `http://127.0.0.1:${API_PORT}` };
  if (mode === "start" && !existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    log("web", "compilando la interfaz (solo la primera vez)…");
    runSync(process.execPath, [NEXT_BIN, "build"], { env });
  }
  const child = spawn(process.execPath, [NEXT_BIN, mode, "-p", String(WEB_PORT)], {
    cwd: ROOT,
    env,
    stdio: "inherit",
  });
  children.push(child);
  child.on("exit", (code) => { if (!stopping) shutdown(code ?? 0); });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
process.on("exit", () => { if (!stopping) children.forEach(killTree); });

if (mode === "backend") {
  if (await portOpen(API_PORT)) {
    log("backend", `ya está en marcha en http://127.0.0.1:${API_PORT}. Puedes cerrar esta ventana.`);
    process.exit(0);
  }
  await startBackend();
  log("backend", `listo en http://127.0.0.1:${API_PORT}. Vuelve a la web; cierra esta ventana (o Ctrl+C) para detenerlo.`);
} else {
  await startBackend();
  log("apuntes", `interfaz en http://localhost:${WEB_PORT}  ·  API en http://localhost:${API_PORT}`);
  startWeb();
}
