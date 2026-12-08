import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PlanOptions, type PlanTicket, render, titleOf, validate } from "./plan.ts";

const SCRIPT = join(import.meta.dir, "plan.ts");
const TEMPLATE = join(import.meta.dir, "../templates/ticket.md");
const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

const L2: PlanOptions = { level: 2, arena: new Set(), contested: false };
const t = (id: string, blockedBy: string[] = [], extra: Partial<PlanTicket> = {}): PlanTicket => ({
  id,
  title: `Title ${id}`,
  playbook: "feature",
  status: "ready",
  blockedBy,
  checks: ["test"],
  updated: new Date(0),
  where: `/abs/${id}.md`,
  ...extra,
});

function ticketFile(dir: string, id: string, blockedBy: string[], title: string) {
  const text = readFileSync(TEMPLATE, "utf8")
    .replace("id: T-01", `id: ${id}`)
    .replace("blocked_by: []", `blocked_by: [${blockedBy.join(", ")}]`)
    .replace("# <id>: <Ticket title>", `# ${id}: ${title}`);
  const p = join(dir, `${id}.md`);
  writeFileSync(p, text);
  return p;
}

function run(...args: string[]) {
  const r = Bun.spawnSync(["bun", SCRIPT, ...args]);
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

describe("titleOf", () => {
  test("strips the id prefix from the ticket heading", () => {
    expect(titleOf("---\nid: T-01\n---\n\n# T-01: Add login\n", "T-01")).toBe("Add login");
  });
  test("falls back to the id when there is no heading", () => {
    expect(titleOf("---\nid: T-01\n---\nbody\n", "T-01")).toBe("T-01");
  });
});

describe("validate", () => {
  test("accepts a clean dependency graph", () => {
    expect(validate([t("T-01"), t("T-02", ["T-01"])], L2)).toEqual([]);
  });
  test("names an unknown blocker, a duplicate id, and a cycle", () => {
    const errs = validate([t("T-01", ["T-02"]), t("T-02", ["T-01"]), t("T-03", ["T-09"]), t("T-03")], L2);
    expect(errs).toContain("T-03 is blocked by T-09, which isn't in this plan");
    expect(errs.some((e) => e.startsWith("duplicate id T-03"))).toBe(true);
    expect(errs).toContain("blocked_by cycle: T-01 → T-02 → T-01");
  });
  test("rejects L3-only flags at L2 and unknown arena ids", () => {
    const errs = validate([t("T-01")], { level: 2, arena: new Set(["T-05"]), contested: true });
    expect(errs).toContain("--arena T-05 isn't in this plan");
    expect(errs).toContain("--arena and --contested are L3 only");
  });
});

describe("render", () => {
  test("L2: table without Arena, roots from the brief, sinks into the smoke run", () => {
    const out = render([t("T-02", ["T-01"]), t("T-01"), t("T-03")], L2);
    expect(out).toContain("| Ticket | Title | Playbook | Checks | Blocked by |\n");
    expect(out.indexOf("[T-01]")).toBeLessThan(out.indexOf("[T-02]"));
    expect(out).toContain("| [T-02](/abs/T-02.md) | Title T-02 | feature | test | T-01 |");
    expect(out).toContain("B --> T_T_01");
    expect(out).toContain("T_T_01 --> T_T_02");
    expect(out).toContain("T_T_02 --> S");
    expect(out).toContain("T_T_03 --> S");
    expect(out).not.toContain("T_T_01 --> S");
    expect(out).toContain('S["smoke run"] --> R["final review"] --> D(["done"])');
  });
  test("L3: Arena column, verify and interrogate steps", () => {
    const out = render([t("T-01"), t("T-02")], { level: 3, arena: new Set(["T-02"]), contested: true });
    expect(out).toContain("| Blocked by | Arena |");
    expect(out).toContain("| — | yes |");
    expect(out).toContain("feature · 1 checks · arena");
    expect(out).toContain("T_T_01 --> V");
    expect(out).toContain('V["verify each ticket<br/>fresh agent"] --> I["interrogate"] --> S[');
  });
  test("escapes pipes in cells and quotes in node labels", () => {
    const out = render([t("T-01", [], { title: 'Fix "a|b"', checks: ["grep x | wc → 1"] })], L2);
    expect(out).toContain('| Fix "a\\|b" |');
    expect(out).toContain("grep x \\| wc → 1");
    expect(out).toContain("Fix #quot;a|b#quot;");
  });
});

describe("cli", () => {
  test("renders real ticket files from the template", () => {
    const dir = mkdtempSync(join(tmpdir(), "jjx-plan-test-"));
    temps.push(dir);
    const a = ticketFile(dir, "T-01", [], "Parse config");
    const b = ticketFile(dir, "T-02", ["T-01"], "Use config");
    const r = run("--level", "3", "--arena", "T-02", a, b);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toContain(`| [T-01](${a}) | Parse config | feature | manual | — |  |`);
    expect(r.out).toContain("T_T_01 --> T_T_02");
  });
  test("exits 1 with the problem on a bad plan", () => {
    const dir = mkdtempSync(join(tmpdir(), "jjx-plan-test-"));
    temps.push(dir);
    const r = run("--level", "2", ticketFile(dir, "T-01", ["T-07"], "x"));
    expect(r.code).toBe(1);
    expect(r.err).toContain("T-01 is blocked by T-07");
  });
  test("exits 1 without a level", () => {
    expect(run("x.md").code).toBe(1);
  });
});
