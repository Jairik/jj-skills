#!/usr/bin/env bun
// Evaluates the jjx risk triggers (NOTES.md "Risk triggers") with [risk] from config.ts.
// Usage: bun risk.ts --planned <file>...   |   bun risk.ts --diff [<base>]   (base: HEAD, includes untracked)
// Prints `<trigger>: <detail>` per fired trigger, or `none`. Always exits 0 on valid input.
//
// Heuristics, kept deliberately simple (the model can always add a review on top):
// - Globs without "/" match the basename anywhere (like .gitignore), so "package.json"
//   also catches workspace manifests. Globs with "/" match the repo-relative path.
// - Test file = code file matching standard test/spec patterns or inside test/tests/__tests__/spec.
// - Source file = code file and not a test file.
// - public-surface: path matches risk.public_api, or (--diff) a changed source file adds/removes
//   an export / module.exports / exports.* line.
// - no-tests: non-deleted changed source file with no test file in its dir, a test subdir, or a sibling test dir.
// - size: --planned counts files only; --diff also counts changed lines (git numstat + untracked).
// - deletion: --diff only. Renames (-M) are not deletions; both old and new paths are checked against globs.
// Without any user config the bundled defaults apply, so this never blocks on setup.
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { gitRoot, loadConfig } from "./config.ts";

const CODE_EXT = /\.(c|cc|cpp|cs|cts|go|h|hpp|java|js|jsx|kt|mjs|cjs|mts|php|py|rb|rs|scala|swift|ts|tsx|vue|svelte)$/;
const TEST_DIRS = ["__tests__", "tests", "test", "spec"];
const TEST_NAME = /[._-](test|spec)\.[^.]+$|^test_.*\.py$|_test\.go$/;
const EXPORT_LINE = /^\s*(export\b|module\.exports\b|exports\.)/;

const isTestFile = (f: string) =>
  CODE_EXT.test(f) && (TEST_NAME.test(basename(f)) || f.split("/").slice(0, -1).some((d) => TEST_DIRS.includes(d)));
const isSource = (f: string) => CODE_EXT.test(f) && !isTestFile(f);
const normDir = (d: string) => (d === "." ? "" : d);
const escPath = (p: string) => p.replace(/\r/g, "\\r").replace(/\n/g, "\\n");
const countLines = (s: string) => (s === "" ? 0 : s.endsWith("\n") ? s.split("\n").length - 1 : s.split("\n").length);
const matches = (file: string, globs: string[]) =>
  globs.some((g) => new Bun.Glob(g).match(g.includes("/") ? file : basename(file)));

function git(root: string, args: string[]): string {
  const r = Bun.spawnSync(["git", ...args], { cwd: root });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString().trim()}`);
  return r.stdout.toString();
}

function defaultBase(root: string): string {
  // Repos with no commits have no HEAD; diff against git's empty tree instead.
  const ok = Bun.spawnSync(["git", "rev-parse", "--verify", "-q", "HEAD"], { cwd: root, stdio: ["ignore", "ignore", "ignore"] });
  return ok.exitCode === 0 ? "HEAD" : git(root, ["hash-object", "-t", "tree", "/dev/null"]).trim();
}

function diffTouchesExport(patch: string): boolean {
  let inHunk = false;
  for (const l of patch.split("\n")) {
    if (l.startsWith("diff --git ")) inHunk = false;
    else if (l.startsWith("@@ ")) inHunk = true;
    else if (inHunk && (l.startsWith("+") || l.startsWith("-")) && EXPORT_LINE.test(l.slice(1))) return true;
  }
  return false;
}

interface Change {
  fileCount: number;
  globPaths: string[]; // repo-relative; includes both old & new paths for renames
  liveFiles: string[]; // non-deleted repo-relative paths (new path for renames)
  deleted: string[];
  changedLines?: number; // undefined for --planned
  exportsChanged: string[];
}

async function diffChanges(root: string, base: string): Promise<Change> {
  // Always pass -z and `--` after base so quoted/special paths and files named HEAD work.
  const tracked: { status: string; oldPath?: string; path: string }[] = [];
  const ns = git(root, ["diff", "-z", "-M", "--name-status", base, "--"]).split("\0");
  for (let i = 0; i + 1 < ns.length; ) {
    const status = ns[i++];
    if (!status) break;
    if (status[0] === "R" || status[0] === "C") tracked.push({ status: status[0], oldPath: ns[i++], path: ns[i++] });
    else tracked.push({ status: status[0], path: ns[i++] });
  }
  const untracked = git(root, ["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(Boolean);

  // numstat prints "-" for binary files (0 lines) and `<add>\t<del>\t\0<old>\0<new>\0` for renames/copies.
  let changedLines = 0;
  const numstat = git(root, ["diff", "-z", "-M", "--numstat", base, "--"]).split("\0");
  for (let i = 0; i < numstat.length; i++) {
    const m = numstat[i].match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
    if (!m) continue;
    changedLines += (Number(m[1]) || 0) + (Number(m[2]) || 0);
    if (m[3] === "") i += 2;
  }

  const exportsChanged = new Set<string>();
  for (const t of tracked) {
    const target = isSource(t.path) ? t.path : t.oldPath && isSource(t.oldPath) ? t.oldPath : null;
    if (!target) continue;
    const paths = t.oldPath ? [t.oldPath, t.path] : [t.path];
    // Per-file diff with --literal-pathspecs avoids parsing quoted patch headers or glob chars in filenames.
    if (diffTouchesExport(git(root, ["--literal-pathspecs", "diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U0", "-M", base, "--", ...paths]))) exportsChanged.add(target);
  }
  for (const f of untracked) {
    let st: ReturnType<typeof lstatSync>;
    try { st = lstatSync(join(root, f)); } catch { continue; }
    if (st.isSymbolicLink()) { changedLines += 1; continue; } // don't follow or scan symlink targets
    if (!st.isFile()) continue;
    const text = await Bun.file(join(root, f)).text().catch(() => "");
    if (text.includes("\0")) continue; // binary file
    changedLines += countLines(text);
    if (isSource(f) && text.split("\n").some((l) => EXPORT_LINE.test(l))) exportsChanged.add(f);
  }

  const deleted = tracked.filter((t) => t.status === "D").map((t) => t.path);
  const liveFiles = [...new Set([...tracked.filter((t) => t.status !== "D").map((t) => t.path), ...untracked])];
  const globPaths = [...new Set([...tracked.flatMap((t) => (t.oldPath ? [t.oldPath, t.path] : [t.path])), ...untracked])];
  const fileCount = new Set([...tracked.map((t) => t.path), ...untracked]).size;
  return { fileCount, globPaths, liveFiles, deleted, changedLines, exportsChanged: [...exportsChanged] };
}

function hasNearbyTest(root: string, file: string, liveChanged: string[]): boolean {
  const dir = dirname(file);
  const dirs = [
    normDir(dir),
    ...TEST_DIRS.map((t) => normDir(join(dir, t))),
    ...(dir === "." ? [] : TEST_DIRS.map((t) => normDir(join(dirname(dir), t)))),
  ];
  // Planned or untracked test files may not exist on disk yet, so live change-set entries count too.
  if (liveChanged.some((c) => dirs.includes(normDir(dirname(c))) && isTestFile(c))) return true;
  return dirs.some((d) => {
    try {
      return readdirSync(join(root, d), { withFileTypes: true }).some((e) => e.isFile() && isTestFile(d ? `${d}/${e.name}` : e.name));
    } catch { return false; }
  });
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  const rawRoot = gitRoot();
  const root = rawRoot && realpathSync(rawRoot);
  if (!root || (mode !== "--planned" && mode !== "--diff") || (mode === "--planned" && !rest.length) || (mode === "--diff" && rest.length > 1)) {
    console.error("usage: bun risk.ts --planned <file>... | --diff [<base>]   (inside a git repo)");
    process.exit(1);
  }
  const risk = ((await loadConfig()).values.risk ?? {}) as Record<string, any>;

  const cwd = realpathSync(process.cwd());
  let change: Change;
  if (mode === "--diff") {
    change = await diffChanges(root, rest[0] ?? defaultBase(root));
  } else {
    const files = [...new Set(rest.map((f) => relative(root, resolve(cwd, f))))];
    change = { fileCount: files.length, globPaths: files, liveFiles: files, deleted: [], exportsChanged: [] };
  }

  const fired: string[] = [];
  const report = (trigger: string, hits: string[]) => hits.length && fired.push(`${trigger}: ${hits.map(escPath).join(", ")}`);

  report("sensitive-path", change.globPaths.filter((f) => matches(f, risk.sensitive ?? [])));
  report("dependency", change.globPaths.filter((f) => matches(f, risk.dependency ?? [])));
  report("public-surface", [...new Set([...change.globPaths.filter((f) => matches(f, risk.public_api ?? [])), ...change.exportsChanged])]);
  const size: string[] = [];
  if (typeof risk.max_files === "number" && change.fileCount > risk.max_files) size.push(`${change.fileCount} files > ${risk.max_files}`);
  if (typeof risk.max_lines === "number" && change.changedLines !== undefined && change.changedLines > risk.max_lines) {
    size.push(`${change.changedLines} lines > ${risk.max_lines}`);
  }
  report("size", size);
  report("deletion", change.deleted);
  report("no-tests", change.liveFiles.filter((f) => isSource(f) && !hasNearbyTest(root, f, change.liveFiles)));

  console.log(fired.length ? fired.join("\n") : "none");
}

if (import.meta.main) await main();
