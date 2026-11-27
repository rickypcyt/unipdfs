import type { FileEntry, TreeNode } from "./types";

export const LATEX_SUFFIX = " VersionLatex";

export function prettyName(name: string): string {
  return name.replace(/\.pdf$/i, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
}

export function pageLabel(pages: number | null): string {
  if (!pages) return "";
  return pages === 1 ? "1 página" : pages + " páginas";
}

function folderKey(folder: string): [number, number, string] {
  const value = (folder || "").toLowerCase();
  const tema = value.match(/tema\s*(\d+)/);
  if (tema) return [0, Number(tema[1]), value];
  if (value.includes("parcial") || value.includes("evalu")) return [1, 0, value];
  return [2, 0, value];
}

export function compareFiles(a: { folder: string; name: string }, b: { folder: string; name: string }): number {
  const ka = folderKey(a.folder);
  const kb = folderKey(b.folder);
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
}

export function countFiles(node: TreeNode): number {
  let total = node.files.length;
  node.folders.forEach((child) => {
    total += countFiles(child);
  });
  return total;
}

function child(node: TreeNode, part: string): TreeNode {
  let next = node.folders.get(part);
  if (!next) {
    next = { name: part, path: node.path ? node.path + "/" + part : part, folders: new Map(), files: [] };
    node.folders.set(part, next);
  }
  return next;
}

export function buildTree(list: FileEntry[], folderList: string[] = []): TreeNode {
  const root: TreeNode = { name: "", path: "", folders: new Map(), files: [] };
  folderList
    .slice()
    .sort((x, y) => compareFiles({ folder: x, name: "" }, { folder: y, name: "" }))
    .forEach((folder) => {
      let node = root;
      folder.split("/").filter(Boolean).forEach((part) => { node = child(node, part); });
    });
  list.slice().sort(compareFiles).forEach((file) => {
    let node = root;
    (file.folder || "").split("/").filter(Boolean).forEach((part) => { node = child(node, part); });
    node.files.push(file);
  });
  return root;
}

/** "Tema 3/Parte I VersionLatex.pdf" se muestra dentro de la tarjeta de "Tema 3/Parte I.pdf". */
export function attachLatexPdfs(list: FileEntry[]): FileEntry[] {
  const byPath = new Map(list.map((f) => [f.path, f]));
  const out: FileEntry[] = [];
  list.forEach((file) => {
    if (file.kind === "pdf" && file.generated && file.name.endsWith(LATEX_SUFFIX + ".pdf")) {
      const original = byPath.get(file.path.slice(0, -(LATEX_SUFFIX + ".pdf").length) + ".pdf");
      if (original) return;
    }
    out.push(file);
  });
  return out.map((file) => {
    const generated = byPath.get(file.path.replace(/\.pdf$/i, "") + LATEX_SUFFIX + ".pdf");
    return file.kind === "pdf" && !file.generated && generated ? { ...file, latexPdf: generated.path } : file;
  });
}

export const extractionDir = (file: FileEntry) => file.path.replace(/\.pdf$/i, "") + "_extraido";

export function matches(file: FileEntry, query: string): boolean {
  if (!query) return true;
  return [file.name, prettyName(file.name), file.folder].join(" ").toLowerCase().includes(query);
}

export function nodeHasMatch(node: TreeNode, query: string): boolean {
  if (!query) return true;
  if (node.path.toLowerCase().includes(query)) return true;
  if (node.files.some((f) => matches(f, query))) return true;
  return [...node.folders.values()].some((c) => nodeHasMatch(c, query));
}
