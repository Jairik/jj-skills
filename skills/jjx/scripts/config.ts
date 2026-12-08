#!/usr/bin/env bun
// Prints the merged jjx config: bundled defaults < global < repo.
// Usage: bun config.ts [--level <0-3>] [--sources]
// Exit 2 when neither a global nor a repo config exists (setup-jjx hasn't run).
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type Layer = "bundled" | "global" | "repo";
type Table = Record<string, unknown>;

export interface Config {
  values: Table;
  sources: Map<string, Layer>; // dotted key -> last contributing layer
  hasUserConfig: boolean; // false = only bundled defaults were found
}

export function gitRoot(cwd = process.cwd()): string | null {
  const r = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"], { cwd, stderr: "ignore" });
  return r.exitCode === 0 ? r.stdout.toString().trim() : null;
}

// The main checkout's root, even from a linked worktree. `.jjx/` is gitignored,
// so a fresh worktree has no repo config of its own.
// Falls back to --show-toplevel when the git dir isn't shared (e.g. --separate-git-dir).
export function mainRoot(cwd: string): string | null {
  const r = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--absolute-git-dir", "--git-common-dir"], { cwd, stderr: "ignore" });
  if (r.exitCode !== 0) return null;
  const [gitDir, commonDir] = r.stdout.toString().trim().split("\n");
  return gitDir === commonDir ? gitRoot(cwd) : dirname(commonDir);
}

function layerPaths(cwd: string): [Layer, string | null][] {
  // HOME first so tests (and sandboxes) can redirect it; homedir() is the fallback.
  const home = process.env.HOME || homedir();
  const root = mainRoot(cwd);
  return [
    ["bundled", join(import.meta.dir, "../templates/config.toml")],
    ["global", join(home, ".config/jjx/config.toml")],
    ["repo", root && join(root, ".jjx/config.toml")],
  ];
}

const isTable = (v: unknown): v is Table => typeof v === "object" && v !== null && !Array.isArray(v);

function merge(into: Table, from: Table, layer: Layer, sources: Map<string, Layer>, prefix = "") {
  for (const [k, v] of Object.entries(from)) {
    const key = prefix ? `${prefix}.${k}` : k;
    const prev = into[k];
    if (isTable(v)) {
      if (!isTable(prev)) into[k] = {};
      merge(into[k] as Table, v, layer, sources, key);
    } else if (layer === "repo" && key.startsWith("risk.") && Array.isArray(v) && Array.isArray(prev)) {
      // Repo risk globs append to the user's defaults, never replace them:
      // a repo config must not silently drop a sensitive-path glob.
      into[k] = [...prev, ...v];
      if (v.length > 0) sources.set(key, layer);
    } else {
      into[k] = v;
      sources.set(key, layer);
    }
  }
}

export async function loadConfig(cwd = process.cwd()): Promise<Config> {
  const values: Table = {};
  const sources = new Map<string, Layer>();
  let hasUserConfig = false;
  for (const [layer, path] of layerPaths(cwd)) {
    if (!path || !existsSync(path)) continue;
    let parsed: Table;
    try {
      parsed = Bun.TOML.parse(await Bun.file(path).text()) as Table;
    } catch (e) {
      throw new Error(`bad TOML in ${path}: ${(e as Error).message}`);
    }
    merge(values, parsed, layer, sources);
    if (layer !== "bundled") hasUserConfig = true;
  }
  return { values, sources, hasUserConfig };
}

// Flattens nested tables to dotted `key = value` lines. JSON literals are valid
// TOML for strings, numbers, booleans and flat arrays, which is all the schema uses.
function flatten(t: Table, prefix = ""): [string, unknown][] {
  return Object.entries(t).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return isTable(v) ? flatten(v, key) : [[key, v] as [string, unknown]];
  });
}

export function render(cfg: Config, opts: { level?: string; sources?: boolean } = {}): string {
  return flatten(cfg.values)
    .filter(([key]) => opts.level === undefined || !key.startsWith("levels.") || key.startsWith(`levels.${opts.level}.`))
    .map(([key, v]) => `${key} = ${JSON.stringify(v)}${opts.sources ? `  # ${cfg.sources.get(key)}` : ""}`)
    .join("\n");
}

if (import.meta.main) {
  const usage = "usage: bun config.ts [--level <0-3>] [--sources]";
  const args = process.argv.slice(2);
  const opts: { level?: string; sources?: boolean } = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--sources") opts.sources = true;
    else if (args[i] === "--level" && /^[0-3]$/.test(args[i + 1] ?? "")) opts.level = args[++i];
    else {
      console.error(usage);
      process.exit(1);
    }
  }
  const cfg = await loadConfig();
  if (!cfg.hasUserConfig) {
    console.log("no config: run /setup-jjx");
    process.exit(2);
  }
  console.log(render(cfg, opts));
}
