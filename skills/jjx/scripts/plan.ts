#!/usr/bin/env bun
// Prints the Tickets table and the Ticket flow diagram for templates/plan.md, so every plan and
// brief shows them the same way. Paste the output unchanged.
// Usage: bun plan.ts --level 2|3 [--arena T-02,T-04] [--contested] <ticket.md>...
// --arena      L3 tickets the brief marks `Arena: yes`.
// --contested  L3 brief says `Contested: yes`: the flow adds an interrogate step.
// Exit 1 on bad usage, an unreadable or malformed ticket, a duplicate id, a blocker that isn't one
// of the given tickets, or a blocked_by cycle. Fix the tickets, then run it again.
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { parseTicket, type Ticket } from "./tickets.ts";

export interface PlanTicket extends Ticket {
  title: string;
}

export interface PlanOptions {
  level: 2 | 3;
  arena: Set<string>;
  contested: boolean;
}

// The heading the ticket template writes: `# T-01: Title`. Falls back to the id.
export function titleOf(text: string, id: string): string {
  const body = text.replace(/^---[\s\S]*?\n---/, "");
  const h = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? id;
  return h.replace(new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[:·-]\\s*`), "") || id;
}

const idNum = (id: string) => Number(/(\d+)\s*$/.exec(id)?.[1] ?? Number.POSITIVE_INFINITY);
const byId = (a: PlanTicket, b: PlanTicket) => idNum(a.id) - idNum(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function validate(tickets: PlanTicket[], o: PlanOptions): string[] {
  const errs: string[] = [];
  const ids = new Map<string, PlanTicket>();
  for (const t of tickets) {
    if (ids.has(t.id)) errs.push(`duplicate id ${t.id}: ${ids.get(t.id)!.where}, ${t.where}`);
    ids.set(t.id, t);
  }
  for (const t of tickets)
    for (const b of t.blockedBy) if (!ids.has(b)) errs.push(`${t.id} is blocked by ${b}, which isn't in this plan`);
  for (const a of o.arena) if (!ids.has(a)) errs.push(`--arena ${a} isn't in this plan`);
  if (o.level < 3 && (o.arena.size || o.contested)) errs.push("--arena and --contested are L3 only");

  // Depth-first walk over blocked_by; a grey node seen again closes a cycle.
  const state = new Map<string, "grey" | "black">();
  const walk = (id: string, path: string[]): void => {
    if (state.get(id) === "black") return;
    if (state.get(id) === "grey") {
      errs.push(`blocked_by cycle: ${[...path.slice(path.indexOf(id)), id].join(" → ")}`);
      return;
    }
    state.set(id, "grey");
    for (const b of ids.get(id)?.blockedBy ?? []) if (ids.has(b)) walk(b, [...path, id]);
    state.set(id, "black");
  };
  for (const id of ids.keys()) walk(id, []);
  return errs;
}

const clip = (s: string, max: number) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};
// A table cell: one line, pipes escaped.
const cell = (s: string, max = 48) => clip(s, max).replace(/\|/g, "\\|");
const label = (s: string) => s.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;");
const node = (id: string) => `T_${id.replace(/[^A-Za-z0-9]/g, "_")}`;

export function render(input: PlanTicket[], o: PlanOptions): string {
  const tickets = [...input].sort(byId);
  const l3 = o.level === 3;
  const head = ["Ticket", "Title", "Playbook", "Checks", "Blocked by", ...(l3 ? ["Arena"] : [])];
  const rows = tickets.map((t) => [
    `[${t.id}](${t.where})`,
    cell(t.title),
    t.playbook ?? "none",
    t.checks?.length ? t.checks.map((c) => cell(c, 32)).join(", ") : "—",
    t.blockedBy.length ? t.blockedBy.join(", ") : "—",
    ...(l3 ? [o.arena.has(t.id) ? "yes" : ""] : []),
  ]);
  const table = [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");

  // Roots start from the brief; tickets nothing waits on feed the run-level steps.
  const blocking = new Set(tickets.flatMap((t) => t.blockedBy));
  const lines = ["flowchart LR", '  B(["brief"])'];
  for (const t of tickets) {
    const tags = [t.playbook ?? "none", `${t.checks?.length ?? 0} checks`, ...(o.arena.has(t.id) ? ["arena"] : [])];
    lines.push(`  ${node(t.id)}["${label(`${t.id} · ${clip(t.title, 36)}`)}<br/>${label(tags.join(" · "))}"]`);
  }
  for (const t of tickets) {
    if (!t.blockedBy.length) lines.push(`  B --> ${node(t.id)}`);
    for (const b of t.blockedBy) lines.push(`  ${node(b)} --> ${node(t.id)}`);
  }
  const tail = [
    ...(l3 ? ['V["verify each ticket<br/>fresh agent"]'] : []),
    ...(o.contested ? ['I["interrogate"]'] : []),
    l3 ? 'S["smoke run<br/>blast-radius"]' : 'S["smoke run"]',
    'R["final review"]',
    'D(["done"])',
  ];
  const first = tail[0]!.split("[")[0]!;
  for (const t of tickets) if (!blocking.has(t.id)) lines.push(`  ${node(t.id)} --> ${first}`);
  lines.push(`  ${tail.join(" --> ")}`);

  return `${table}\n\n\`\`\`mermaid\n${lines.join("\n")}\n\`\`\``;
}

if (import.meta.main) {
  const usage = "usage: bun plan.ts --level 2|3 [--arena T-02,T-04] [--contested] <ticket.md>...";
  const args = process.argv.slice(2);
  const o: PlanOptions = { level: 2, arena: new Set(), contested: false };
  const files: string[] = [];
  let level: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--level") level = args[++i];
    else if (a === "--arena") for (const id of (args[++i] ?? "").split(",")) id.trim() && o.arena.add(id.trim());
    else if (a === "--contested") o.contested = true;
    else if (a.startsWith("--")) {
      console.error(`unknown flag ${a}\n${usage}`);
      process.exit(1);
    } else files.push(a);
  }
  if ((level !== "2" && level !== "3") || !files.length) {
    console.error(usage);
    process.exit(1);
  }
  o.level = Number(level) as 2 | 3;

  const tickets: PlanTicket[] = [];
  const errs: string[] = [];
  for (const f of files) {
    const path = resolve(f);
    let text: string;
    try {
      text = readFileSync(path, "utf8");
    } catch (e) {
      errs.push(`${path}: ${(e as Error).message}`);
      continue;
    }
    const t = parseTicket(text, path, statSync(path).mtime);
    if ("error" in t) errs.push(`${path}: ${t.error}`);
    else tickets.push({ ...t, title: titleOf(text, t.id) });
  }
  errs.push(...validate(tickets, o));
  if (errs.length) {
    console.error(errs.join("\n"));
    process.exit(1);
  }
  console.log(render(tickets, o));
}
