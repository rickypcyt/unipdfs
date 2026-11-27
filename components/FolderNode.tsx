"use client";

import { ChevronRight, Hammer } from "lucide-react";
import { countFiles, matches, nodeHasMatch } from "@/lib/tree";
import type { FileEntry, LatexItem, TreeNode, View } from "@/lib/types";
import { FileCard } from "./FileCard";

export interface TreeActions {
  query: string;
  collapsed: Set<string>;
  currentPath: string | null;
  currentView: View | null;
  failed: Set<string>;
  latex: Record<string, LatexItem>;
  onCompile: (file: FileEntry) => void;
  onCompileFolder: (path: string) => void;
  onOpenTex: (pdfPath: string) => void;
  onToggle: (key: string) => void;
  onOpen: (file: FileEntry, view: View) => void;
  onRename: (file: FileEntry, newName: string) => Promise<void>;
  onExtract: (file: FileEntry) => void;
  onStats: (file: FileEntry) => void;
}

export function FolderNode({ node, depth, a }: { node: TreeNode; depth: number; a: TreeActions }) {
  const key = node.path.toLowerCase();
  const searching = Boolean(a.query);
  if (!nodeHasMatch(node, a.query)) return null;
  const closed = a.collapsed.has(key) && !searching;

  return (
    <section className="grid gap-2">
      <div className="group/folder flex items-stretch gap-1.5">
        <button
          type="button"
          onClick={() => a.onToggle(key)}
          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-panel px-3 py-2.5 text-left shadow-card transition hover:border-strong hover:bg-surface2 ${
            depth === 0 ? "text-[15px] font-extrabold" : "text-sm font-bold"
          }`}
        >
          <ChevronRight size={16} className={`shrink-0 text-muted transition-transform duration-150 ${closed ? "" : "rotate-90"}`} />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{node.name}</span>
          <span className="min-w-7 shrink-0 rounded-full border border-line bg-surface2 px-2 text-center text-xs leading-5.5 font-bold text-muted">
            {countFiles(node)}
          </span>
        </button>
        <button
          type="button"
          title="Compilar en segundo plano el LaTeX de todos los PDF de esta carpeta"
          onClick={() => a.onCompileFolder(node.path)}
          className="grid w-10 shrink-0 place-items-center rounded-xl border border-line bg-panel text-muted opacity-0 shadow-card transition group-hover/folder:opacity-100 focus-visible:opacity-100 hover:border-accent hover:bg-accent-soft hover:text-accent"
        >
          <Hammer size={15} />
        </button>
      </div>
      {!closed && (
        <div className="ml-2.5 grid gap-2 border-l-2 border-line pl-3">
          {[...node.folders.values()].map((child) => (
            <FolderNode key={child.path} node={child} depth={depth + 1} a={a} />
          ))}
          {node.files
            .filter((f) => matches(f, a.query))
            .map((file) => (
              <FileCard
                key={file.path}
                file={file}
                active={a.currentPath === file.path}
                activeView={a.currentPath === file.path ? a.currentView : null}
                failed={a.failed.has(file.path)}
                latex={a.latex[file.path]}
                onCompile={a.onCompile}
                onOpen={a.onOpen}
                onRename={a.onRename}
                onExtract={a.onExtract}
                onStats={a.onStats}
              />
            ))}
        </div>
      )}
    </section>
  );
}
