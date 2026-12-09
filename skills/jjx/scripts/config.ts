#!/usr/bin/env bun
// Prints the merged jjx config: bundled defaults < global < repo < local.
// Usage: bun config.ts [--level <0-3>] [--sources]
// Exit 2 when no user config exists (setup-jjx hasn't run). Exit 1 on a bad or invalid config.
// --sources also prints a `# <layer>: <path>` header line for every file that was read.
//
// Repo layer: `.jjx/config.toml` (gitignored, or committed in setup option B) or a committed root
// `jjx.toml` (option C). The current checkout is tried first, so a worktree sees the committed
// config at its own commit; then the primary checkout, where a gitignored config lives.
// Local layer: `.jjx/local.toml` in the primary checkout, always gitignored (personal overrides).
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export type Layer = "bundled" | "global" | "repo" | "local";
type Table = Record<string, unknown>;

export interface Config {
  values: Table;
  sources: Map<string, Layer>; // dotted key -> last contributing layer
  files: [Layer, string][]; // every file read, in merge order
  hasUserConfig: boolean; // false = only bundled defaults were found
}

export function gitRoot(cwd = process.cwd()): string | null {
  const r = Bun.spawnSync(["git", "rev-parse", "--show-toplevel"], { cwd, stderr: "ignore" });
  return r.exitCode === 0 ? r.stdout.toString().trim() : null;
}

// The main checkout's root, even from a linked worktree. `.jjx/` state is gitignored,
// so a fresh worktree has none of its own.
// Falls back to --show-toplevel when the git dir isn't shared (e.g. --separate-git-dir).
export function mainRoot(cwd: string): string | null {
  const r = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--absolute-git-dir", "--git-common-dir"], { cwd, stderr: "ignore" });
  if (r.exitCode !== 0) return null;
  const [gitDir, commonDir] = r.stdout.toString().trim().split("\n");
  return gitDir === commonDir ? gitRoot(cwd) : dirname(commonDir);
}

// The first root (current checkout, then primary) holding a repo config. Both spellings in one
// root is an error: setup writes exactly one, so two means a half-finished switch between options.
function repoConfigPath(cwd: string): string | null {
  const roots = [...new Set([gitRoot(cwd), mainRoot(cwd)].filter((r): r is string => r !== null))];
  for (const root of roots) {
    const found = [join(root, ".jjx/config.toml"), join(root, "jjx.toml")].filter((p) => existsSync(p));
    if (found.length > 1) throw new Error(`both ${found.join(" and ")} exist: keep one (re-run /setup-jjx)`);
    if (found.length) return found[0]!;
  }
  return null;
}

function layerPaths(cwd: string): [Layer, string | null][] {
  // HOME first so tests (and sandboxes) can redirect it; homedir() is the fallback.
  const home = process.env.HOME || homedir();
  const root = mainRoot(cwd);
  return [
    ["bundled", join(import.meta.dir, "../templates/config.toml")],
    ["global", join(home, ".config/jjx/config.toml")],
    ["repo", repoConfigPath(cwd)],
    ["local", root && join(root, ".jjx/local.toml")],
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
    } else if ((layer === "repo" || layer === "local") && key.startsWith("risk.") && Array.isArray(v) && Array.isArray(prev)) {
      // Repo and local risk globs append to the user's defaults, never replace them:
      // a repo config must not silently drop a sensitive-path glob.
      into[k] = [...prev, ...v];
      if (v.length > 0) sources.set(key, layer);
    } else {
      into[k] = v;
      sources.set(key, layer);
    }
  }
}

// Keys renamed by the tracker redesign. No fallback: an old key is an error naming the new one.
const RENAMED: [string, string][] = [
  ["human", "trackers.external.type"],
  ["agent_dir", "trackers.internal.dir"],
];
const EXTERNAL_TYPES = ["markdown", "github", "linear"];

export function validate(values: Table, files: [Layer, string][]): void {
  const t = isTable(values.trackers) ? values.trackers : {};
  for (const [old, now] of RENAMED) {
    if (old in t) throw new Error(`trackers.${old} was renamed to ${now} (files: ${files.map(([, p]) => p).join(", ")})`);
  }
  const ext = isTable(t.external) ? t.external : {};
  const int = isTable(t.internal) ? t.internal : {};
  if (!EXTERNAL_TYPES.includes(String(ext.type))) {
    throw new Error(`trackers.external.type must be one of ${EXTERNAL_TYPES.join(" | ")}, got ${JSON.stringify(ext.type)}`);
  }
  if (int.type !== "markdown") {
    throw new Error(
      `trackers.internal.type must be "markdown", got ${JSON.stringify(int.type)}: GitHub and Linear aren't supported for the internal tracker yet`,
    );
  }
}

export interface Trackers {
  external: { type: "markdown" | "github" | "linear"; dir: string } & Table; // human-facing
  internal: { type: "markdown"; dir: string }; // agent-facing
}

// Valid after loadConfig: the bundled template supplies both tables and validate checks the types.
export function trackers(cfg: Config): Trackers {
  return cfg.values.trackers as unknown as Trackers;
}

export async function loadConfig(cwd = process.cwd()): Promise<Config> {
  const values: Table = {};
  const sources = new Map<string, Layer>();
  const files: [Layer, string][] = [];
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
    files.push([layer, path]);
    if (layer !== "bundled") hasUserConfig = true;
  }
  validate(values, files);
  return { values, sources, files, hasUserConfig };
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
  const header = opts.sources ? cfg.files.map(([layer, path]) => `# ${layer}: ${path}`) : [];
  const body = flatten(cfg.values)
    .filter(([key]) => opts.level === undefined || !key.startsWith("levels.") || key.startsWith(`levels.${opts.level}.`))
    .map(([key, v]) => `${key} = ${JSON.stringify(v)}${opts.sources ? `  # ${cfg.sources.get(key)}` : ""}`);
  return [...header, ...body].join("\n");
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
  let cfg: Config;
  try {
    cfg = await loadConfig();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
  if (!cfg.hasUserConfig) {
    console.log("no config: run /setup-jjx");
    process.exit(2);
  }
  console.log(render(cfg, opts));
}
