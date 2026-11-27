export type Kind = "pdf" | "md" | "tex";
export type View = "pdf" | "txt" | "md" | "tex" | "latexpdf";

export interface FileEntry {
  path: string;
  name: string;
  kind: Kind;
  folder: string;
  size: number;
  modified: number;
  pages: number | null;
  generated: boolean;
  extracted: boolean | null;
  garbled: number | null;
  latexPdf?: string;
}

export interface FilesResponse {
  configured: boolean;
  root: string;
  files: FileEntry[];
  folders?: string[];
  subjects?: string[];
}

export interface RecentRoot {
  path: string;
  name: string;
  exists: boolean;
}

export interface RootsResponse {
  ok: boolean;
  root: string;
  recent: RecentRoot[];
  error?: string;
}

export interface TreeNode {
  name: string;
  path: string;
  folders: Map<string, TreeNode>;
  files: FileEntry[];
}

export interface Tab {
  path: string;
  name: string;
  view: View;
}

export interface ExtractStatus {
  running: boolean;
  current?: string;
  done: number;
  total: number;
  errors?: Record<string, string>;
}

export interface LatexItem {
  state: "queued" | "running" | "done" | "skipped" | "error";
  error?: string;
  log?: string;
  tex?: string;
}

export interface LatexQueue {
  running: boolean;
  queued: number;
  total: number;
  done: number;
  current: string[];
  workers: number;
  items: Record<string, LatexItem>;
}

export interface StatRow {
  key: string;
  label: string;
  blocked?: boolean;
  chars?: number;
  nospace?: number;
  alnum?: number;
  words?: number;
  lines?: number;
  kept?: number;
}

export interface StatsResponse {
  ok: boolean;
  error?: string;
  rows: StatRow[];
  pages: number;
  flagged?: number;
}

export interface ApiResult {
  ok?: boolean;
  error?: string;
  [key: string]: unknown;
}
