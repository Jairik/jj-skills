#!/usr/bin/env bun
// Applies the get-next-ticket and look-for-stale-tickets rules to the internal (agent-facing)
// tracker, or with --external to the external (human-facing) one.
// Usage: bun tickets.ts next  [--dir <path>] [--external | --issues]
//        bun tickets.ts stale [--dir <path>] [--days 14] [--closed <ref,...>] [--repo <owner/repo>] [--external | --issues]
// --dir     ticket folder (default: trackers.internal.dir, resolved from the primary checkout).
//           A relative path also resolves against the primary checkout, even from a linked worktree.
//           Only the top-level `*.md` files of that folder are read (ids are per folder), and a
//           map-this `map.md` is skipped. For a map-this map, pass its folder (`<internal.dir>/<slug>`)
//           or its drafted leaves (`<internal.dir>/<slug>/leaves`), each a separate id space.
// --external  the external tracker, by `trackers.external.type`. markdown: read `trackers.external.dir`
//           (flat, ids `I-NN`) with the GitHub rules below: only issues with a `level` are candidates
//           (the map parent has none), and every file's status still counts for blockers. github: the
//           same as --issues. linear: not supported yet (exit 1).
//           A default (no --dir) external.dir is read from the current checkout when it exists there
//           (committed, setup options B and C), else from the primary checkout.
// --closed  external_issue refs the caller found closed on GitHub (`#12`, `owner/repo#12`, or an issue URL).
//           Not needed when the external tracker is markdown: `stale` reads each `I-NN` file's status.
// --repo    the current repo, `owner/repo`: a bare ref (`#12`, `12`) means this repo's issue. Default:
//           the primary checkout's `origin` remote, also when `--repo` is empty. With neither, a
//           bare ref matches only bare refs.
// --issues  read `gh issue list --state all --json number,title,state,labels,updatedAt,body`
//           from stdin and apply the same rules to GitHub issues instead of ticket files.
// Output is one line per finding, `<kind>: <id> · …`. Exit 1 on bad usage or unreadable input.
// A `next:` line shows `L<n> · <playbook>`, or `type:<type>` for a map-this decision ticket.
//
// Rules:
// - next: first ticket (lowest id, numeric: T-2 < T-10) with status `ready` whose every
//   `blocked_by` id is `done`. A blocker id that matches no ticket counts as not done.
// - stale: not `done`/`skipped`, and no change for `--days` (default 14) or more. "Change" is the
//   file's mtime (tickets are gitignored, so there is no commit history to read). For issues it is `updatedAt`.
// - closable: not `done`/`skipped`, and its `external_issue` is closed: listed in `--closed`, or,
//   with a markdown external tracker, an `I-NN` file there that is `done`/`skipped`. When the state
//   can't be known (GitHub without `--closed`, or a ref with no matching file), it prints a `check:`
//   line per `external_issue` instead.
// - Malformed ticket files are reported on `malformed:` lines and skipped; they never crash a run.
import { existsSync, readdirSync, statSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gitRoot, loadConfig, mainRoot, trackers } from "./config.ts";

const DAY = 86_400_000;

export interface Ticket {
  id: string;
  level?: number;
  playbook?: string;
  type?: string; // map-this decision tickets: research | prototype | grilling | task. They have no level or playbook.
  status: string;
  blockedBy: string[];
  externalIssue?: string;
  checks?: string[]; // the `checks:` lines, as written
  updated: Date; // last change: file mtime, or the issue's updatedAt
  where: string; // file path, or the issue title
}

// Ids compare by their trailing number, so T-2 sorts before T-10. Ties fall back to the
// text, then the location, so the order never depends on directory listing order.
const idNum = (id: string) => {
  const m = /(\d+)\s*$/.exec(id);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
};
const byId = (a: Ticket, b: Ticket) => {
  const n = idNum(a.id) - idNum(b.id);
  if (n) return n; // 0 and NaN (both infinite) both fall through
  return a.id < b.id ? -1 : a.id > b.id ? 1 : a.where < b.where ? -1 : a.where > b.where ? 1 : 0;
};

// ---- frontmatter: the small YAML subset in templates/ticket.md ----

// The statuses templates/ticket.md allows; anything else is reported as malformed.
const STATUSES = ["ready", "in-progress", "done", "stuck", "skipped"];

// A scalar: quoted text, or bare text up to a ` #` comment. A bare `#12` is a ref, not a
// comment; only `#` followed by whitespace (or nothing) starts one.
function scalar(raw: string): string {
  const v = raw.trim();
  const q = v[0];
  if (q === '"' || q === "'") {
    const end = v.indexOf(q, 1);
    return end === -1 ? v.slice(1) : v.slice(1, end);
  }
  if (/^#(\s|$)/.test(v)) return "";
  return v.replace(/\s#.*$/, "").trim();
}

// `[]`, `[a, "b"]`, a lone scalar, or (when `raw` is empty) the `- item` lines under the key.
function list(raw: string, block: string[]): string[] | null {
  const v = raw.trim();
  if (v.startsWith("[")) {
    const end = v.indexOf("]");
    if (end === -1) return null;
    return v
      .slice(1, end)
      .split(",")
      .map(scalar)
      .filter(Boolean);
  }
  if (scalar(v) === "") return block.map(scalar).filter(Boolean);
  return [scalar(v)];
}

export function parseTicket(text: string, where: string, updated: Date): Ticket | { error: string } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return { error: "no frontmatter" };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end === -1) return { error: "frontmatter not closed" };

  const fields = new Map<string, string>();
  const blocks = new Map<string, string[]>(); // key -> its `- item` lines
  let key = "";
  for (const line of lines.slice(1, end)) {
    const kv = /^([A-Za-z_][\w-]*):(.*)$/.exec(line);
    // YAML allows a block sequence at the parent's indent (`blocked_by:` / `- T-01`), so an item
    // may start at column 0. There it needs a space after the dash, which keeps a `---` fence and
    // `-5`-style text out. A `key: value` line is matched by `kv` first and never reaches here.
    const item = /^(?:\s+-\s*|-\s+)(.*)$/.exec(line);
    if (kv) {
      key = kv[1]!;
      fields.set(key, kv[2]!);
      blocks.set(key, []);
    } else if (item && key) {
      blocks.get(key)!.push(item[1]!);
    }
  }

  const id = scalar(fields.get("id") ?? "");
  if (!id) return { error: "missing id" };
  const status = scalar(fields.get("status") ?? "").toLowerCase();
  if (!status) return { error: "missing status" };
  if (!STATUSES.includes(status)) return { error: `unknown status "${status}"` };
  const blockedBy = list(fields.get("blocked_by") ?? "", blocks.get("blocked_by") ?? []);
  if (!blockedBy) return { error: "bad blocked_by list" };

  // `2` or `L2` (break-this-shi writes levels as L0-L3); anything else leaves the level unknown.
  const level = /^L?(\d+)$/i.exec(scalar(fields.get("level") ?? ""))?.[1];
  return {
    id,
    level: level === undefined ? undefined : Number(level),
    playbook: scalar(fields.get("playbook") ?? "") || undefined,
    type: scalar(fields.get("type") ?? "") || undefined,
    status,
    blockedBy,
    externalIssue: scalar(fields.get("external_issue") ?? "") || undefined,
    checks: list(fields.get("checks") ?? "", blocks.get("checks") ?? []) ?? [],
    updated,
    where,
  };
}

export interface Read {
  tickets: Ticket[];
  bad: string[]; // `<file>: <problem>`
  missing: boolean; // the folder does not exist
}

export function readTickets(dir: string): Read {
  if (!existsSync(dir)) return { tickets: [], bad: [], missing: true };
  if (!statSync(dir).isDirectory()) throw new Error(`not a folder: ${dir}`);
  const tickets: Ticket[] = [];
  const bad: string[] = [];
  const seen = new Set<string>();
  // `map.md` is map-this's index file: it has no frontmatter and is not a ticket.
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "map.md").sort()) {
    const path = join(dir, name);
    try {
      const st = statSync(path);
      if (!st.isFile()) continue;
      const t = parseTicket(readFileSync(path, "utf8"), path, st.mtime);
      if ("error" in t) bad.push(`${name}: ${t.error}`);
      else if (seen.has(t.id)) bad.push(`${name}: duplicate id ${t.id}`);
      else {
        seen.add(t.id);
        tickets.push(t);
      }
    } catch (e) {
      bad.push(`${name}: ${(e as Error).message}`);
    }
  }
  return { tickets, bad: bad.sort(), missing: false };
}

// ---- GitHub issues (--issues): the same rules, mapped from `gh issue list --json` ----

// Open issue = `ready`, closed = `done`. Only issues with an `L:<n>` label are candidates (and can
// be stale): that is what map-this puts on every leaf, and it leaves out the parent map issue.
// Blockers are the `blockedBy` list (when the JSON has one) plus `Blocked by #N` lines in the body,
// merged. Blocker state comes from `issueStatuses`, which covers unlabelled issues too.
export function issuesToTickets(input: unknown): Ticket[] {
  if (!Array.isArray(input)) throw new Error("expected a JSON array of issues");
  const out: Ticket[] = [];
  for (const raw of input as Record<string, unknown>[]) {
    if (typeof raw?.number !== "number") throw new Error("issue without a number");
    const labels = ((raw.labels as unknown[]) ?? []).map((l) => (typeof l === "string" ? l : String((l as { name?: string })?.name ?? "")));
    const level = labels.map((l) => /^L:(\d)$/i.exec(l)?.[1]).find((m) => m !== undefined);
    if (level === undefined) continue;

    // Merge both sources: a native list must not hide a `Blocked by` line in the body (an issue with
    // a closed native blocker and an open body blocker still waits). The Set drops duplicates.
    const blockers = new Set<string>();
    if (Array.isArray(raw.blockedBy)) {
      for (const b of raw.blockedBy) blockers.add(`#${String(typeof b === "object" && b ? (b as { number?: unknown }).number : b).replace(/^#/, "")}`);
    }
    for (const line of String(raw.body ?? "").split(/\r?\n/)) {
      const m = /^\s*(?:[-*]\s*)?blocked by:?\s+(.*)$/i.exec(line);
      if (m) for (const r of m[1]!.matchAll(/#(\d+)/g)) blockers.add(`#${r[1]}`);
    }

    out.push({
      id: `#${raw.number}`,
      level: Number(level),
      playbook: labels.map((l) => /^playbook:(.+)$/i.exec(l)?.[1]).find(Boolean),
      status: String(raw.state ?? "").toLowerCase() === "closed" ? "done" : "ready",
      blockedBy: [...blockers],
      updated: new Date(String(raw.updatedAt ?? "")), // an unparseable date is NaN, so never stale
      where: String(raw.title ?? ""),
    });
  }
  return out;
}

// Every issue's state, labelled or not, keyed by `#<n>`: open = `ready`, closed = `done`. A blocker
// is often not a leaf (a closed prerequisite, the parent map), so its state must not depend on the
// `L:<n>` label. A blocker absent from the input stays `missing`.
export function issueStatuses(input: unknown): Map<string, string> {
  if (!Array.isArray(input)) throw new Error("expected a JSON array of issues");
  const out = new Map<string, string>();
  for (const raw of input as Record<string, unknown>[]) {
    if (typeof raw?.number !== "number") throw new Error("issue without a number");
    out.set(`#${raw.number}`, String(raw.state ?? "").toLowerCase() === "closed" ? "done" : "ready");
  }
  return out;
}

// ---- the rules ----

export interface Next {
  next?: Ticket;
  blocked: { ticket: Ticket; why: string[] }[]; // ready tickets still waiting, `<id> <status|missing>` each
}

// `known` adds statuses for ids that are not in `tickets` (--issues: unlabelled issues still have a
// state). A ticket's own status wins over `known`.
export function pickNext(tickets: Ticket[], known: Map<string, string> = new Map()): Next {
  const status = new Map([...known, ...tickets.map((t): [string, string] => [t.id, t.status])]);
  const blocked: Next["blocked"] = [];
  let next: Ticket | undefined;
  for (const ticket of tickets.filter((t) => t.status === "ready").sort(byId)) {
    const why = ticket.blockedBy.filter((b) => status.get(b) !== "done").map((b) => `${b} ${status.get(b) ?? "missing"}`);
    if (why.length) blocked.push({ ticket, why });
    else next ??= ticket;
  }
  return { next, blocked };
}

// The `owner/repo` (lowercase) in a GitHub remote URL: https (`https://github.com/o/r.git`), ssh
// (`ssh://git@github.com/o/r.git`) or scp-style (`git@github.com:o/r.git`). Anything else is unknown.
export function repoFromRemote(url: string): string | undefined {
  const m = /github\.com[:/]([^/\s:]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(url.trim());
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : undefined;
}

// "Refs" differ in spelling (`#12`, `12`, `owner/repo#12`, a URL). An issue ref is its number plus
// the repo. A bare ref (`#12`, `12`) is the current repo's issue, so it gets `repo` when that is
// known; anything else compares as lowercase text.
function parseRef(r: string, repo?: string): { repo?: string; num: string } | { text: string } {
  const t = r.trim();
  const m = /^(?:https?:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/issues\/|([^/\s#]+\/[^/\s#]+)?#|)(\d+)\/?$/i.exec(t);
  if (!m) return { text: t.toLowerCase() };
  return { repo: (m[1] ?? m[2] ?? repo)?.toLowerCase(), num: m[3]! };
}

// Same issue when the numbers and the repos match. With no known repo, a bare ref has none, so it
// matches only another bare ref.
function sameRef(a: string, b: string, repo?: string): boolean {
  const x = parseRef(a, repo);
  const y = parseRef(b, repo);
  if ("text" in x || "text" in y) return "text" in x && "text" in y && x.text === y.text;
  return x.num === y.num && x.repo === y.repo;
}

export interface Stale {
  stale: { ticket: Ticket; days: number }[];
  closable: Ticket[]; // linked external issue is closed
  check: Ticket[]; // has an external_issue whose state is unknown
}

// Is this external ref closed? `undefined` = unknown, which prints a `check:` line.
export type ClosedLookup = (ref: string) => boolean | undefined;

// `closed` is a list of closed refs (a ref not in it is open) or a lookup. `repo` is the current repo
// as `owner/repo`, for qualifying bare refs in a list.
export function findStale(tickets: Ticket[], now: Date, days: number, closed?: string[] | ClosedLookup, repo?: string): Stale {
  const lookup: ClosedLookup | undefined = Array.isArray(closed) ? (ref) => closed.some((c) => sameRef(c, ref, repo)) : closed;
  const r: Stale = { stale: [], closable: [], check: [] };
  for (const ticket of [...tickets].sort(byId)) {
    if (ticket.status === "done" || ticket.status === "skipped") continue;
    const age = Math.floor((now.getTime() - ticket.updated.getTime()) / DAY);
    if (age >= days) r.stale.push({ ticket, days: age });
    if (!ticket.externalIssue) continue;
    const isClosed = lookup?.(ticket.externalIssue);
    if (isClosed === undefined) r.check.push(ticket);
    else if (isClosed) r.closable.push(ticket);
  }
  return r;
}

// ---- output ----

const malformed = (bad: string[]) => bad.map((b) => `malformed: ${b}`);
const notFound = (dir?: string) => ` (no tickets: ${dir ?? "folder"} not found)`;

export function renderNext(r: Next, bad: string[], missing: boolean, dir?: string): string {
  // A decision ticket (map-this) has a type and no stored level or playbook; show the type instead.
  const kind = r.next?.type ? `type:${r.next.type}` : `L${r.next?.level ?? "?"} · ${r.next?.playbook ?? "none"}`;
  const head = r.next
    ? `next: ${r.next.id} · ${kind} · ${r.next.where}`
    :`next: none ready${missing ? notFound(dir) : ""}`;
  const blocked = r.blocked.map((b) => `blocked: ${b.ticket.id} · waiting on ${b.why.join(", ")}`);
  return [head, ...blocked, ...malformed(bad)].join("\n");
}

export function renderStale(r: Stale, bad: string[], missing = false, dir?: string): string {
  const lines = [
    ...r.stale.map((s) => `stale: ${s.ticket.id} · ${s.days}d since change · ${s.ticket.where}`),
    ...r.closable.map((t) => `closable: ${t.id} · external issue ${t.externalIssue} is closed · ${t.where}`),
    ...r.check.map((t) => `check: ${t.id} · external_issue ${t.externalIssue}`),
  ];
  if (!r.stale.length && !r.closable.length) lines.unshift(`stale: none${missing ? notFound(dir) : ""}`);
  return [...lines, ...malformed(bad)].join("\n");
}

// ---- markdown external tracker ----

// The external markdown folder read like GitHub issues: every file's status counts for blockers,
// but only files with a `level` are candidates (map-this's parent issue has none).
export function externalMarkdown(read: Read): { read: Read; known: Map<string, string> } {
  return {
    read: { ...read, tickets: read.tickets.filter((t) => t.level !== undefined) },
    known: new Map(read.tickets.map((t): [string, string] => [t.id, t.status])),
  };
}

// External refs resolved against the markdown folder: `done`/`skipped` is closed, other statuses
// are open, and a ref with no matching file is unknown.
export function markdownLookup(external: Ticket[]): ClosedLookup {
  const status = new Map(external.map((t): [string, string] => [t.id.toLowerCase(), t.status]));
  return (ref) => {
    const s = status.get(ref.trim().toLowerCase());
    return s === undefined ? undefined : s === "done" || s === "skipped";
  };
}

// ---- CLI ----

if (import.meta.main) {
  const usage =
    "usage: bun tickets.ts next [--dir <path>] [--external | --issues] | stale [--dir <path>] [--days <n>] [--closed <ref,...>] [--repo <owner/repo>] [--external | --issues]";
  const fail = (msg: string): never => {
    console.error(msg);
    process.exit(1);
  };
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd !== "next" && cmd !== "stale") fail(usage);

  let dir: string | undefined;
  let days = 14;
  let closed: string[] | undefined;
  let repo: string | undefined;
  let issues = false;
  let external = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = args[i + 1];
    if (a === "--issues") issues = true;
    else if (a === "--external") external = true;
    else if (a === "--dir" && value !== undefined) {
      dir = value;
      i++;
    } else if (a === "--repo" && value !== undefined && (value === "" || /^[^/\s]+\/[^/\s]+$/.test(value))) {
      if (value) repo = value.toLowerCase(); // empty = unset (a failed `gh repo view`), so origin applies
      i++;
    } else if (a === "--closed" && value !== undefined) {
      closed = value.split(",").map((s) => s.trim()).filter(Boolean);
      i++;
    } else if (a === "--days" && /^\d+$/.test(value ?? "")) {
      days = Number(value);
      i++;
    } else fail(usage);
  }
  if (issues && external) fail(usage);

  try {
    const cfg = await loadConfig();
    const tr = trackers(cfg);
    // Folders are read from the primary checkout, where gitignored state lives and map-this writes,
    // so a relative `--dir` resolves against it, not the cwd.
    const root = mainRoot(process.cwd()) ?? process.cwd();
    // External markdown issues may be committed, so the current checkout wins when it has them.
    const here = gitRoot(process.cwd());
    const externalDir = resolve(here && existsSync(resolve(here, tr.external.dir)) ? here : root, tr.external.dir);
    if (external) {
      if (tr.external.type === "linear") fail("the linear external tracker is not supported yet");
      if (tr.external.type === "github") issues = true;
    }

    let read: Read;
    let known: Map<string, string> | undefined; // every issue's state, for blocker lookups
    if (issues) {
      let json: unknown;
      try {
        json = JSON.parse(await Bun.stdin.text());
      } catch (e) {
        fail(`invalid issue JSON: ${(e as Error).message}`);
      }
      read = { tickets: issuesToTickets(json), bad: [], missing: false };
      known = issueStatuses(json);
    } else {
      dir = dir === undefined && external ? externalDir : resolve(root, dir ?? tr.internal.dir);
      read = readTickets(dir);
      if (external) ({ read, known } = externalMarkdown(read));
    }
    if (cmd === "next") console.log(renderNext(pickNext(read.tickets, known), read.bad, read.missing, dir));
    else {
      let lookup: string[] | ClosedLookup | undefined = closed;
      if (closed === undefined && !issues && !external && tr.external.type === "markdown") {
        lookup = markdownLookup(readTickets(externalDir).tickets);
      }
      // Bare refs in `--closed` and `external_issue` are qualified with the current repo: `--repo`, else origin.
      if (repo === undefined && closed !== undefined) {
        const url = Bun.spawnSync(["git", "remote", "get-url", "origin"], { cwd: root, stderr: "ignore" }).stdout.toString();
        repo = repoFromRemote(url);
      }
      console.log(renderStale(findStale(read.tickets, new Date(), days, lookup, repo), read.bad, read.missing, dir));
    }
  } catch (e) {
    fail((e as Error).message);
  }
}
