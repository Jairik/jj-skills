import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  findStale,
  issuesToTickets,
  issueStatuses,
  parseTicket,
  pickNext,
  readTickets,
  renderNext,
  renderStale,
  repoFromRemote,
  type Ticket,
} from "./tickets.ts";

const SCRIPT = join(import.meta.dir, "tickets.ts");
const DAY = 86_400_000;
const NOW = new Date("2026-12-08T12:00:00Z");
const temps: string[] = [];

afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

function tmp(prefix = "jjx-tickets-test-") {
  const d = mkdtempSync(join(tmpdir(), prefix));
  temps.push(d);
  return d;
}

// A ticket file shaped like templates/ticket.md; `lines` adds extra frontmatter lines.
function ticketFile(id: string, o: { status?: string; blocked_by?: string; external_issue?: string; level?: number; lines?: string } = {}) {
  return `---
id: ${id}
level: ${o.level ?? 1}
playbook: feature
status: ${o.status ?? "ready"}            # ready | in-progress | done | stuck | skipped
blocked_by: ${o.blocked_by ?? "[]"}
external_issue: ${o.external_issue ?? '""'}          # optional URL or #N
checks:                  # <=3 lines
  - manual
  - \`bun test → pass\`
${o.lines ?? ""}---

# ${id}: title
`;
}

// `base` is the clock the age is counted back from: NOW for pure tests, the real clock for CLI runs.
function writeTicket(dir: string, name: string, body: string, ageDays = 0, base = NOW) {
  mkdirSync(dir, { recursive: true });
  const p = join(dir, name);
  writeFileSync(p, body);
  const t = new Date(base.getTime() - ageDays * DAY);
  utimesSync(p, t, t);
  return p;
}

const T = (id: string, o: Partial<Ticket> = {}): Ticket => ({
  id,
  status: "ready",
  blockedBy: [],
  updated: NOW,
  where: `/x/${id}.md`,
  ...o,
});

describe("parseTicket", () => {
  test("reads the template shape: scalars, comments, empty inline list, block list", () => {
    const t = parseTicket(ticketFile("T-01", { level: 2 }), "/x/T-01.md", NOW);
    expect(t).toEqual({
      id: "T-01",
      level: 2,
      playbook: "feature",
      status: "ready",
      blockedBy: [],
      externalIssue: undefined,
      checks: ["manual", "`bun test → pass`"],
      updated: NOW,
      where: "/x/T-01.md",
    });
  });

  test("reads inline and block blocked_by lists, quoted items, and a quoted external_issue", () => {
    const inline = parseTicket(ticketFile("T-03", { blocked_by: `[T-01, "T-02"]`, external_issue: `"#12"` }), "w", NOW);
    expect(inline).toMatchObject({ blockedBy: ["T-01", "T-02"], externalIssue: "#12" });

    const block = parseTicket(ticketFile("T-04", { blocked_by: "\n  - T-01\n  - T-02 # why" }), "w", NOW);
    expect(block).toMatchObject({ blockedBy: ["T-01", "T-02"] });
  });

  test("reads an unindented block list (valid YAML: `key:` then `- item` at column 0)", () => {
    // A dropped list would leave blockedBy empty and offer a blocked ticket as next.
    const block = parseTicket(ticketFile("T-04", { blocked_by: "\n- T-01\n- T-02 # why\n-   \"T-03\"" }), "w", NOW);
    expect(block).toMatchObject({ blockedBy: ["T-01", "T-02", "T-03"] });
  });

  test("an unindented checks list is read as checks, not mixed into blocked_by", () => {
    const text = "---\nid: T-01\nstatus: ready\nblocked_by:\n- T-00\nchecks:\n- manual\n- `bun test → pass`\nexternal_issue: \"#7\"\n---\n";
    expect(parseTicket(text, "w", NOW)).toMatchObject({ blockedBy: ["T-00"], externalIssue: "#7" });
    // Unindented checks right after an empty inline blocked_by must leave it empty.
    const empty = "---\nid: T-01\nstatus: ready\nblocked_by: []\nchecks:\n- manual\n---\n";
    expect(parseTicket(empty, "w", NOW)).toMatchObject({ blockedBy: [] });
  });

  test("the closing '---' fence and 'key: value' lines are never list items", () => {
    // `---` starts with a dash but is the fence; a `- ` item needs a space after the dash.
    expect(parseTicket("---\nid: T-01\nstatus: ready\nblocked_by:\n---\n", "w", NOW)).toMatchObject({ blockedBy: [] });
    expect(parseTicket("---\nid: T-01\nstatus: ready\nblocked_by:\nlevel: 2\n---\n", "w", NOW)).toMatchObject({ blockedBy: [], level: 2 });
  });

  test("a level may carry an L prefix (L0-L3, any case); a bare number still works", () => {
    for (const [raw, want] of [["L2", 2], ["l3", 3], ["L0", 0], ["0", 0], ["3", 3]] as const) {
      expect(parseTicket(`---\nid: T-01\nlevel: ${raw}\nstatus: ready\n---\n`, "w", NOW)).toMatchObject({ level: want });
    }
    for (const raw of ["L", "LL2", "two", ""]) {
      expect(parseTicket(`---\nid: T-01\nlevel: ${raw}\nstatus: ready\n---\n`, "w", NOW)).toMatchObject({ level: undefined });
    }
  });

  test("a bare '#12' external_issue is the ref, not a comment", () => {
    expect(parseTicket(ticketFile("T-01", { external_issue: "#12" }), "w", NOW)).toMatchObject({ externalIssue: "#12" });
    expect(parseTicket(ticketFile("T-01", { external_issue: "# optional" }), "w", NOW)).toMatchObject({ externalIssue: undefined });
  });

  test("handles CRLF line endings and a single scalar blocked_by", () => {
    const text = ticketFile("T-02", { blocked_by: "T-01" }).replace(/\n/g, "\r\n");
    expect(parseTicket(text, "w", NOW)).toMatchObject({ id: "T-02", status: "ready", blockedBy: ["T-01"] });
  });

  test("reports malformed frontmatter instead of throwing", () => {
    expect(parseTicket("# just a note\n", "w", NOW)).toEqual({ error: "no frontmatter" });
    expect(parseTicket("---\nid: T-01\nstatus: ready\n", "w", NOW)).toEqual({ error: "frontmatter not closed" });
    expect(parseTicket("---\nstatus: ready\n---\n", "w", NOW)).toEqual({ error: "missing id" });
    expect(parseTicket("---\nid: T-01\n---\n", "w", NOW)).toEqual({ error: "missing status" });
    expect(parseTicket("---\nid: T-01\nstatus: ready\nblocked_by: [T-01\n---\n", "w", NOW)).toEqual({ error: "bad blocked_by list" });
  });

  test("a status outside the template's five is malformed; case is ignored", () => {
    expect(parseTicket("---\nid: T-01\nstatus: finished\n---\n", "w", NOW)).toEqual({ error: 'unknown status "finished"' });
    expect(parseTicket("---\nid: T-01\nstatus: ready|done\n---\n", "w", NOW)).toEqual({ error: 'unknown status "ready|done"' });
    for (const s of ["ready", "in-progress", "done", "stuck", "skipped"]) {
      expect(parseTicket(`---\nid: T-01\nstatus: ${s}\n---\n`, "w", NOW)).toMatchObject({ status: s });
    }
    expect(parseTicket("---\nid: T-01\nstatus: Ready\n---\n", "w", NOW)).toMatchObject({ status: "ready" });
  });
});

describe("parseTicket: decision tickets", () => {
  // map-this tickets carry a `type` and no level or playbook.
  const decision = "---\nid: T-01\ntype: research        # research | prototype | grilling | task\nstatus: ready\nblocked_by: []\n---\n";

  test("reads the type; level and playbook stay unset", () => {
    expect(parseTicket(decision, "w", NOW)).toMatchObject({ id: "T-01", type: "research", level: undefined, playbook: undefined });
  });

  test("a ticket with no type has none", () => {
    expect(parseTicket(ticketFile("T-01"), "w", NOW)).toMatchObject({ type: undefined });
  });
});

describe("repoFromRemote", () => {
  test("reads owner/repo from https, ssh and scp-style GitHub remotes, lowercased", () => {
    for (const url of [
      "https://github.com/Jairik/jj-skills.git",
      "https://github.com/Jairik/jj-skills",
      "https://user@github.com/Jairik/jj-skills.git",
      "git@github.com:Jairik/jj-skills.git",
      "git@github.com:Jairik/jj-skills",
      "ssh://git@github.com/Jairik/jj-skills.git",
      "https://github.com/Jairik/jj-skills/\n",
    ]) {
      expect(repoFromRemote(url)).toBe("jairik/jj-skills");
    }
  });

  test("anything else is unknown", () => {
    for (const url of ["", "/home/me/repo", "https://example.com/o/r.git", "https://github.com/o"]) {
      expect(repoFromRemote(url)).toBeUndefined();
    }
  });
});

describe("readTickets", () => {
  test("empty dir and missing dir give no tickets", () => {
    const dir = tmp();
    expect(readTickets(dir)).toEqual({ tickets: [], bad: [], missing: false });
    expect(readTickets(join(dir, "nope"))).toEqual({ tickets: [], bad: [], missing: true });
  });

  test("reports malformed files and duplicate ids but still reads the rest; ignores non-.md files", () => {
    const dir = tmp();
    writeTicket(dir, "T-01.md", ticketFile("T-01"));
    writeTicket(dir, "broken.md", "no frontmatter here\n");
    writeTicket(dir, "T-01b.md", ticketFile("T-01"));
    writeTicket(dir, "notes.txt", "ignore me");
    const r = readTickets(dir);
    expect(r.tickets.map((t) => t.id)).toEqual(["T-01"]);
    expect(r.bad).toEqual(["T-01b.md: duplicate id T-01", "broken.md: no frontmatter"]);
  });

  test("skips map.md (map-this's index, no frontmatter) and reads only top-level files", () => {
    const dir = tmp();
    writeTicket(dir, "map.md", "## Destination\n\nsomewhere\n");
    writeTicket(dir, "T-01.md", ticketFile("T-01"));
    writeTicket(join(dir, "leaves"), "T-01.md", ticketFile("T-01"));
    const r = readTickets(dir);
    expect(r.tickets.map((t) => t.id)).toEqual(["T-01"]);
    expect(r.bad).toEqual([]);
  });

  test("a path that is a file, not a folder, throws a clear error", () => {
    const dir = tmp();
    const file = writeTicket(dir, "T-01.md", ticketFile("T-01"));
    expect(() => readTickets(file)).toThrow(`not a folder: ${file}`);
  });

  test("uses the file mtime as the last change", () => {
    const dir = tmp();
    writeTicket(dir, "T-01.md", ticketFile("T-01"), 20);
    expect(readTickets(dir).tickets[0]!.updated.getTime()).toBe(NOW.getTime() - 20 * DAY);
  });
});

describe("pickNext", () => {
  test("lowest id wins, compared numerically (T-2 before T-10)", () => {
    const { next } = pickNext([T("T-10"), T("T-2"), T("T-11")]);
    expect(next?.id).toBe("T-2");
  });

  test("a ticket blocked by a not-done ticket is skipped for the next unblocked one", () => {
    const r = pickNext([T("T-01", { status: "in-progress" }), T("T-02", { blockedBy: ["T-01"] }), T("T-03")]);
    expect(r.next?.id).toBe("T-03");
    expect(r.blocked.map((b) => [b.ticket.id, b.why])).toEqual([["T-02", ["T-01 in-progress"]]]);
  });

  test("a done blocker unblocks; only `ready` tickets are candidates", () => {
    const r = pickNext([
      T("T-01", { status: "done" }),
      T("T-02", { status: "stuck" }),
      T("T-03", { status: "skipped" }),
      T("T-04", { blockedBy: ["T-01"] }),
    ]);
    expect(r.next?.id).toBe("T-04");
    expect(r.blocked).toEqual([]);
  });

  test("a missing blocker id blocks, and says so", () => {
    const r = pickNext([T("T-01", { blockedBy: ["T-99"] })]);
    expect(r.next).toBeUndefined();
    expect(r.blocked[0]!.why).toEqual(["T-99 missing"]);
  });

  test("lists every unfinished blocker; a self-blocked ticket never becomes next", () => {
    const r = pickNext([T("T-01", { status: "ready", blockedBy: ["T-01", "T-05"] })]);
    expect(r.next).toBeUndefined();
    expect(r.blocked[0]!.why).toEqual(["T-01 ready", "T-05 missing"]);
  });

  test("blocked chain: the head of the chain is next", () => {
    const r = pickNext([T("T-02", { blockedBy: ["T-01"] }), T("T-01")]);
    expect(r.next?.id).toBe("T-01");
  });

  test("ties (same number, different spelling) resolve the same way in any input order", () => {
    const a = T("T-02", { where: "/x/a.md" });
    const b = T("T-2", { where: "/x/b.md" });
    expect(pickNext([a, b]).next?.id).toBe(pickNext([b, a]).next?.id);
  });

  test("nothing ready", () => {
    expect(pickNext([]).next).toBeUndefined();
    expect(pickNext([T("T-01", { status: "done" })]).next).toBeUndefined();
  });
});

describe("findStale", () => {
  test("flags tickets unchanged for 14 days or more, not fewer", () => {
    const r = findStale([T("T-01", { updated: new Date(NOW.getTime() - 14 * DAY) }), T("T-02", { updated: new Date(NOW.getTime() - 13 * DAY) })], NOW, 14);
    expect(r.stale.map((s) => [s.ticket.id, s.days])).toEqual([["T-01", 14]]);
  });

  test("--days changes the threshold", () => {
    const old = new Date(NOW.getTime() - 5 * DAY);
    expect(findStale([T("T-01", { updated: old })], NOW, 14).stale).toEqual([]);
    expect(findStale([T("T-01", { updated: old })], NOW, 3).stale).toHaveLength(1);
  });

  test("done and skipped tickets are never reported", () => {
    const old = new Date(NOW.getTime() - 90 * DAY);
    const r = findStale([T("T-01", { status: "done", updated: old, externalIssue: "#1" }), T("T-02", { status: "skipped", updated: old })], NOW, 14, ["#1"]);
    expect(r).toEqual({ stale: [], closable: [], check: [] });
  });

  test("a closed external issue makes an open ticket closable, matching URL and #N spellings", () => {
    const r = findStale(
      [T("T-01", { externalIssue: "#12" }), T("T-02", { externalIssue: "https://github.com/o/r/issues/12" }), T("T-03", { externalIssue: "#13" })],
      NOW,
      14,
      ["#12"],
      "o/r",
    );
    expect(r.closable.map((t) => t.id)).toEqual(["T-01", "T-02"]);
    expect(r.check).toEqual([]);
  });

  // A bare ref (`#12`, `12`) is the current repo's issue, so it is qualified with `repo` first.
  const refs = () => [
    T("T-01", { externalIssue: "other/repo#12" }),
    T("T-02", { externalIssue: "o/r#12" }),
    T("T-03", { externalIssue: "https://github.com/O/R/issues/12" }),
    T("T-04", { externalIssue: "https://github.com/other/repo/issues/12" }),
    T("T-05", { externalIssue: "#12" }),
    T("T-06", { externalIssue: "12" }),
  ];
  const closableIds = (closed: string[], repo?: string) => findStale(refs(), NOW, 14, closed, repo).closable.map((t) => t.id);

  test("closing another repo's #12 does not close a ticket linked to this repo's #12", () => {
    expect(closableIds(["other/repo#12"], "o/r")).toEqual(["T-01", "T-04"]);
  });

  test("closing this repo's #12, bare or named, closes every spelling of it", () => {
    expect(closableIds(["o/r#12"], "o/r")).toEqual(["T-02", "T-03", "T-05", "T-06"]);
    expect(closableIds(["#12"], "o/r")).toEqual(["T-02", "T-03", "T-05", "T-06"]);
    expect(closableIds(["12"], "o/r")).toEqual(["T-02", "T-03", "T-05", "T-06"]);
    expect(closableIds(["#12"], "O/R")).toEqual(["T-02", "T-03", "T-05", "T-06"]); // repo case is ignored
  });

  test("without a known repo, a bare ref matches only bare refs", () => {
    expect(closableIds(["o/r#12"])).toEqual(["T-02", "T-03"]);
    expect(closableIds(["#12"])).toEqual(["T-05", "T-06"]);
    const bare = findStale([T("T-01", { externalIssue: "o/r#12" }), T("T-02", { externalIssue: "#13" })], NOW, 14, ["12"]);
    expect(bare.closable).toEqual([]);
  });

  test("without a closed list, tickets with a external_issue are listed to check", () => {
    const r = findStale([T("T-01", { externalIssue: "#12" }), T("T-02")], NOW, 14);
    expect(r.check.map((t) => t.id)).toEqual(["T-01"]);
    expect(r.closable).toEqual([]);
  });

  test("stale and closable can both apply to one ticket", () => {
    const r = findStale([T("T-01", { externalIssue: "#4", updated: new Date(NOW.getTime() - 30 * DAY) })], NOW, 14, ["#4"]);
    expect(r.stale).toHaveLength(1);
    expect(r.closable).toHaveLength(1);
  });
});

describe("issuesToTickets (--issues)", () => {
  const issues = [
    { number: 1, title: "Map: big thing", state: "OPEN", labels: [{ name: "map" }], updatedAt: "2026-12-01T00:00:00Z", body: "" },
    { number: 2, title: "Leaf A", state: "CLOSED", labels: [{ name: "L:2" }, { name: "playbook:feature" }], updatedAt: "2026-12-01T00:00:00Z", body: "" },
    { number: 3, title: "Leaf B", state: "OPEN", labels: [{ name: "L:1" }], updatedAt: "2026-11-01T00:00:00Z", body: "text\n\nBlocked by #2\n- Blocked by #4" },
    { number: 4, title: "Leaf C", state: "open", labels: ["L:3", "playbook:bug-fix"], updatedAt: "2026-12-02T00:00:00Z", body: "" },
    { number: 5, title: "Leaf D", state: "OPEN", labels: [{ name: "L:0" }], updatedAt: "2026-12-02T00:00:00Z", body: "ignored", blockedBy: [2] },
  ];

  test("only issues with an L:<n> label are tickets; maps level, playbook, state, blockers", () => {
    const ts = issuesToTickets(issues);
    expect(ts.map((t) => t.id)).toEqual(["#2", "#3", "#4", "#5"]);
    expect(ts[0]).toMatchObject({ level: 2, playbook: "feature", status: "done" });
    expect(ts[1]).toMatchObject({ level: 1, status: "ready", blockedBy: ["#2", "#4"], where: "Leaf B" });
    expect(ts[2]).toMatchObject({ level: 3, playbook: "bug-fix", status: "ready" });
    expect(ts[3]).toMatchObject({ blockedBy: ["#2"] }); // native blockedBy; this body has no `Blocked by` line
  });

  test("next = lowest open unblocked issue; an open blocker blocks, a closed one does not", () => {
    const r = pickNext(issuesToTickets(issues));
    expect(r.next?.id).toBe("#4");
    expect(r.blocked.map((b) => [b.ticket.id, b.why])).toEqual([["#3", ["#4 ready"]]]);
  });

  test("a blocker absent from the list counts as missing", () => {
    const r = pickNext(issuesToTickets([{ number: 7, title: "x", state: "OPEN", labels: ["L:1"], updatedAt: "2026-12-01T00:00:00Z", body: "Blocked by #99" }]));
    expect(r.next).toBeUndefined();
    expect(r.blocked[0]!.why).toEqual(["#99 missing"]);
  });

  // Issues for the blocker tests: `labels` defaults to an L:1 leaf.
  const issue = (number: number, o: { state?: string; labels?: string[]; body?: string; blockedBy?: unknown[] } = {}) => ({
    number,
    title: `Issue ${number}`,
    state: o.state ?? "OPEN",
    labels: o.labels ?? ["L:1"],
    updatedAt: "2026-12-01T00:00:00Z",
    body: o.body ?? "",
    ...(o.blockedBy ? { blockedBy: o.blockedBy } : {}),
  });
  const next = (input: ReturnType<typeof issue>[]) => pickNext(issuesToTickets(input), issueStatuses(input));

  test("a native blockedBy list and the body's `Blocked by` lines are merged and deduped", () => {
    // Native #1 is closed, but the body also names open #3: the issue must still wait on #3.
    const input = [
      issue(1, { state: "CLOSED" }),
      issue(3),
      issue(10, { blockedBy: [1, { number: 3 }, "#1"], body: "Blocked by: #3\n- Blocked by #4, #1" }),
    ];
    expect(issuesToTickets(input).find((t) => t.id === "#10")!.blockedBy).toEqual(["#1", "#3", "#4"]);
    const r = next(input);
    expect(r.next?.id).toBe("#3");
    expect(r.blocked.map((b) => [b.ticket.id, b.why])).toEqual([["#10", ["#3 ready", "#4 missing"]]]);
  });

  test("a closed blocker without an L:<n> label still counts as done", () => {
    // #1 is unlabelled (e.g. a closed prerequisite): it is never a candidate, but its state unblocks #2.
    const input = [issue(1, { state: "CLOSED", labels: ["bug"] }), issue(2, { blockedBy: [1] })];
    expect(issuesToTickets(input).map((t) => t.id)).toEqual(["#2"]);
    expect(next(input).next?.id).toBe("#2");
  });

  test("an open blocker without an L:<n> label blocks, and is never offered as next or stale", () => {
    const input = [issue(1, { labels: ["map"] }), issue(2, { body: "Blocked by #1" })];
    const r = next(input);
    expect(r.next).toBeUndefined();
    expect(r.blocked.map((b) => [b.ticket.id, b.why])).toEqual([["#2", ["#1 ready"]]]);
    expect(findStale(issuesToTickets(input), NOW, 0).stale.map((s) => s.ticket.id)).toEqual(["#2"]);
  });

  test("staleness uses updatedAt", () => {
    const r = findStale(issuesToTickets(issues), NOW, 14);
    expect(r.stale.map((s) => [s.ticket.id, s.days])).toEqual([["#3", 37]]);
  });

  test("rejects input that is not a list of issues", () => {
    expect(() => issuesToTickets({})).toThrow("expected a JSON array of issues");
    expect(() => issuesToTickets([{ title: "no number" }])).toThrow("issue without a number");
  });
});

describe("render", () => {
  test("renderNext: next line, blocked reasons, malformed files", () => {
    const out = renderNext({ next: T("T-03", { level: 2, playbook: "feature" }), blocked: [{ ticket: T("T-04"), why: ["T-03 ready", "T-99 missing"] }] }, ["bad.md: missing id"], false);
    expect(out).toBe(
      ["next: T-03 · L2 · feature · /x/T-03.md", "blocked: T-04 · waiting on T-03 ready, T-99 missing", "malformed: bad.md: missing id"].join("\n"),
    );
  });

  test("renderNext: none ready, level or playbook unknown", () => {
    expect(renderNext({ blocked: [] }, [], false)).toBe("next: none ready");
    expect(renderNext({ next: T("T-01"), blocked: [] }, [], false)).toBe("next: T-01 · L? · none · /x/T-01.md");
  });

  test("renderNext: a decision ticket shows its type in place of level and playbook", () => {
    expect(renderNext({ next: T("T-01", { type: "research" }), blocked: [] }, [], false)).toBe("next: T-01 · type:research · /x/T-01.md");
  });

  test("renderNext: an empty or missing dir says where it looked", () => {
    expect(renderNext({ blocked: [] }, [], true, "/d")).toBe("next: none ready (no tickets: /d not found)");
  });

  test("renderStale: stale, closable, check, and nothing", () => {
    const out = renderStale(
      { stale: [{ ticket: T("T-01"), days: 20 }], closable: [T("T-02", { externalIssue: "#12", where: "/x/T-02.md" })], check: [T("T-03", { externalIssue: "#14" })] },
      [],
    );
    expect(out).toBe(["stale: T-01 · 20d since change · /x/T-01.md", "closable: T-02 · external issue #12 is closed · /x/T-02.md", "check: T-03 · external_issue #14"].join("\n"));
    expect(renderStale({ stale: [], closable: [], check: [] }, ["x.md: no frontmatter"])).toBe("stale: none\nmalformed: x.md: no frontmatter");
  });
});

describe("tickets.ts CLI", () => {
  function run(args: string[], o: { cwd?: string; home?: string; stdin?: string } = {}) {
    const r = Bun.spawnSync(["bun", SCRIPT, ...args], {
      cwd: o.cwd ?? tmp("jjx-tickets-cwd-"), // never this repo, whose own .jjx/ would leak in
      env: { ...process.env, HOME: o.home ?? tmp("jjx-tickets-home-") },
      stdin: o.stdin === undefined ? undefined : new TextEncoder().encode(o.stdin),
    });
    return { code: r.exitCode, out: r.stdout.toString().trim(), err: r.stderr.toString().trim() };
  }

  test("next --dir prints the next ticket, then blocked and malformed lines", () => {
    const dir = tmp();
    const p1 = writeTicket(dir, "T-01.md", ticketFile("T-01", { status: "in-progress" }));
    writeTicket(dir, "T-02.md", ticketFile("T-02", { blocked_by: "[T-01]" }));
    const p3 = writeTicket(dir, "T-10.md", ticketFile("T-10", { level: 3 }));
    writeTicket(dir, "oops.md", "nope");
    const r = run(["next", "--dir", dir]);
    expect(r.code).toBe(0);
    expect(r.out.split("\n")).toEqual([
      `next: T-10 · L3 · feature · ${p3}`,
      "blocked: T-02 · waiting on T-01 in-progress",
      "malformed: oops.md: no frontmatter",
    ]);
    expect(p1).toContain("T-01.md");
  });

  test("stale --dir reports by mtime; --closed turns external_issue refs into closable lines", () => {
    const dir = tmp();
    const now = new Date();
    const p1 = writeTicket(dir, "T-01.md", ticketFile("T-01", { external_issue: '"#12"' }), 0, now);
    const p2 = writeTicket(dir, "T-02.md", ticketFile("T-02"), 20, now);

    const first = run(["stale", "--dir", dir]);
    expect(first.out.split("\n")).toEqual([`stale: T-02 · 20d since change · ${p2}`, "check: T-01 · external_issue #12"]);

    const second = run(["stale", "--dir", dir, "--closed", "#12,#99"]);
    expect(second.out.split("\n")).toEqual([`stale: T-02 · 20d since change · ${p2}`, `closable: T-01 · external issue #12 is closed · ${p1}`]);

    expect(run(["stale", "--dir", dir, "--days", "30"]).out).toBe("stale: none\ncheck: T-01 · external_issue #12");
  });

  test("an empty dir is not an error", () => {
    const dir = tmp();
    expect(run(["next", "--dir", dir])).toMatchObject({ code: 0, out: "next: none ready" });
    expect(run(["stale", "--dir", dir])).toMatchObject({ code: 0, out: "stale: none" });
    expect(run(["next", "--dir", join(dir, "nope")]).out).toContain("not found");
  });

  test("--dir that is a file exits 1 with a clear message", () => {
    const dir = tmp();
    const file = writeTicket(dir, "T-01.md", ticketFile("T-01"));
    const r = run(["next", "--dir", file]);
    expect(r.code).toBe(1);
    expect(r.err).toBe(`not a folder: ${file}`);
  });

  test("a map folder: map.md is skipped, and --dir reaches its tickets and its leaves", () => {
    const dir = tmp();
    const slug = join(dir, "my-map");
    writeTicket(slug, "map.md", "## Destination\n\nsomewhere\n");
    const p1 = writeTicket(slug, "T-01.md", ticketFile("T-01"));
    writeTicket(slug, "T-02.md", ticketFile("T-02", { blocked_by: "[T-01]" }));
    const leaf = writeTicket(join(slug, "leaves"), "T-03.md", ticketFile("T-03"));
    expect(run(["next", "--dir", slug]).out).toBe(`next: T-01 · L1 · feature · ${p1}\nblocked: T-02 · waiting on T-01 ready`);
    expect(run(["next", "--dir", join(slug, "leaves")]).out).toBe(`next: T-03 · L1 · feature · ${leaf}`);
  });

  test("--issues reads gh issue JSON from stdin", () => {
    const json = JSON.stringify([
      { number: 5, title: "Leaf", state: "OPEN", labels: [{ name: "L:2" }, { name: "playbook:feature" }], updatedAt: "2020-01-01T00:00:00Z", body: "" },
    ]);
    expect(run(["next", "--issues"], { stdin: json }).out).toBe("next: #5 · L2 · feature · Leaf");
    expect(run(["stale", "--issues"], { stdin: json }).out).toMatch(/^stale: #5 · \d+d since change · Leaf$/);
    // End to end: a closed, unlabelled blocker unblocks #7 through the CLI.
    const chain = JSON.stringify([
      { number: 6, title: "Prereq", state: "CLOSED", labels: [], updatedAt: "2020-01-01T00:00:00Z", body: "" },
      { number: 7, title: "Leaf", state: "OPEN", labels: ["L:1"], updatedAt: "2020-01-01T00:00:00Z", body: "Blocked by #6" },
    ]);
    expect(run(["next", "--issues"], { stdin: chain }).out).toBe("next: #7 · L1 · none · Leaf");
    const bad = run(["next", "--issues"], { stdin: "not json" });
    expect(bad.code).toBe(1);
    expect(bad.err).toContain("invalid issue JSON");
  });

  test("the default dir is trackers.internal.dir in the primary checkout, even from a worktree", () => {
    const base = tmp();
    const repo = join(base, "repo");
    mkdirSync(repo);
    const git = (...a: string[]) => Bun.spawnSync(["git", ...a], { cwd: repo });
    git("init", "-q");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "i");
    writeFileSync(join(repo, ".gitignore"), ".jjx/\n");
    mkdirSync(join(repo, ".jjx"));
    writeFileSync(join(repo, ".jjx/config.toml"), `[trackers.internal]\ndir = "work/tix"\n`);
    const p = writeTicket(join(repo, "work/tix"), "T-01.md", ticketFile("T-01"));
    const wt = join(base, "wt");
    expect(git("worktree", "add", "-q", wt).exitCode).toBe(0);

    expect(run(["next"], { cwd: wt }).out).toBe(`next: T-01 · L1 · feature · ${p}`);
    expect(run(["next"], { cwd: repo }).out).toBe(`next: T-01 · L1 · feature · ${p}`);
  });

  // A primary checkout with one commit and a linked worktree beside it.
  function repoWithWorktree() {
    const base = tmp();
    const repo = join(base, "repo");
    mkdirSync(repo);
    const git = (...a: string[]) => Bun.spawnSync(["git", ...a], { cwd: repo });
    git("init", "-q");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "i");
    const wt = join(base, "wt");
    expect(git("worktree", "add", "-q", wt).exitCode).toBe(0);
    return { repo, wt, git };
  }

  test("a relative --dir resolves against the primary checkout, even from a worktree; a decision ticket prints its type", () => {
    const { repo, wt } = repoWithWorktree();
    const slug = join(repo, ".jjx/tickets/my-map");
    writeTicket(slug, "map.md", "## Destination\n\nsomewhere\n");
    const p = writeTicket(slug, "T-01.md", "---\nid: T-01\ntype: research\nstatus: ready\nblocked_by: []\n---\n");

    expect(run(["next", "--dir", ".jjx/tickets/my-map"], { cwd: wt }).out).toBe(`next: T-01 · type:research · ${p}`);
    expect(run(["next", "--dir", ".jjx/tickets/my-map"], { cwd: repo }).out).toBe(`next: T-01 · type:research · ${p}`);
    expect(run(["next", "--dir", slug], { cwd: wt }).out).toBe(`next: T-01 · type:research · ${p}`); // absolute stays as given
  });

  test("stale --closed qualifies bare refs with --repo, else with the origin remote of the primary checkout", () => {
    const { repo, wt, git } = repoWithWorktree();
    const dir = tmp();
    writeTicket(dir, "T-01.md", ticketFile("T-01", { external_issue: "#12" }));
    writeTicket(dir, "T-02.md", ticketFile("T-02", { external_issue: "other/repo#12" }));
    const closable = (args: string[], cwd?: string) =>
      run(["stale", "--dir", dir, ...args], { cwd })
        .out.split("\n")
        .filter((l) => l.startsWith("closable:"))
        .map((l) => l.split(" ")[1]);

    // No --repo and no origin: a bare ref matches only bare refs.
    expect(closable(["--closed", "#12"], wt)).toEqual(["T-01"]);
    expect(closable(["--closed", "other/repo#12"], wt)).toEqual(["T-02"]);
    expect(closable(["--closed", "o/r#12"], wt)).toEqual([]);

    expect(closable(["--closed", "other/repo#12", "--repo", "o/r"], wt)).toEqual(["T-02"]);
    expect(closable(["--closed", "o/r#12", "--repo", "o/r"], wt)).toEqual(["T-01"]);
    expect(closable(["--closed", "#12", "--repo", "other/repo"], wt)).toEqual(["T-01", "T-02"]); // bare #12 is other/repo's here

    git("remote", "add", "origin", "git@github.com:o/r.git");
    expect(closable(["--closed", "o/r#12"], wt)).toEqual(["T-01"]);
    expect(closable(["--closed", "other/repo#12"], wt)).toEqual(["T-02"]);
    expect(closable(["--closed", "o/r#12"], repo)).toEqual(["T-01"]);
    expect(closable(["--closed", "o/r#12", "--repo", "x/y"], wt)).toEqual([]); // --repo beats origin
  });

  // `gh repo view` prints nothing when gh is missing or offline, so the caller passes `--repo ""`.
  test("an empty --repo counts as unset: it falls back to the origin remote instead of failing", () => {
    const { wt, git } = repoWithWorktree();
    git("remote", "add", "origin", "git@github.com:o/r.git");
    const dir = tmp();
    writeTicket(dir, "T-01.md", ticketFile("T-01", { external_issue: "#12" }));
    const r = run(["stale", "--dir", dir, "--closed", "o/r#12", "--repo", ""], { cwd: wt });
    expect(r.code).toBe(0);
    expect(r.out).toContain("closable: T-01");
  });

  test("the bundled default (.jjx/tickets) applies with no config", () => {
    const base = tmp();
    const repo = join(base, "repo");
    mkdirSync(repo);
    Bun.spawnSync(["git", "init", "-q"], { cwd: repo });
    const p = writeTicket(join(repo, ".jjx/tickets"), "T-01.md", ticketFile("T-01"));
    expect(run(["next"], { cwd: repo }).out).toBe(`next: T-01 · L1 · feature · ${p}`);
  });

  // A repo whose external tracker is markdown (the bundled default), with issues in .jjx/issues.
  function repoWithExternal() {
    const base = tmp();
    const repo = join(base, "repo");
    mkdirSync(repo);
    Bun.spawnSync(["git", "init", "-q"], { cwd: repo });
    return { repo, issues: join(repo, ".jjx/issues"), tickets: join(repo, ".jjx/tickets") };
  }

  test("next --external reads the markdown issues folder; a level-less parent blocks but is never next", () => {
    const { repo, issues } = repoWithExternal();
    writeTicket(issues, "I-01.md", "---\nid: I-01\nstatus: ready\nblocked_by: []\n---\n# map parent\n");
    writeTicket(issues, "I-02.md", ticketFile("I-02", { status: "done" }));
    const p3 = writeTicket(issues, "I-03.md", ticketFile("I-03", { blocked_by: "[I-02]" }));
    writeTicket(issues, "I-04.md", ticketFile("I-04", { blocked_by: "[I-01]" }));

    const out = run(["next", "--external"], { cwd: repo }).out.split("\n");
    expect(out[0]).toBe(`next: I-03 · L1 · feature · ${p3}`);
    expect(out).toContain("blocked: I-04 · waiting on I-01 ready");
  });

  test("stale resolves external_issue against the markdown issues folder without --closed", () => {
    const { repo, issues, tickets } = repoWithExternal();
    const now = new Date();
    writeTicket(issues, "I-01.md", ticketFile("I-01", { status: "done" }));
    writeTicket(issues, "I-02.md", ticketFile("I-02"));
    writeTicket(tickets, "T-01.md", ticketFile("T-01", { external_issue: "I-01" }), 0, now);
    writeTicket(tickets, "T-02.md", ticketFile("T-02", { external_issue: "I-02" }), 0, now);
    writeTicket(tickets, "T-03.md", ticketFile("T-03", { external_issue: "I-09" }), 0, now);

    const out = run(["stale"], { cwd: repo }).out.split("\n");
    expect(out.some((l) => l.startsWith("closable: T-01 · external issue I-01 is closed"))).toBe(true);
    expect(out.some((l) => l.includes("T-02"))).toBe(false);
    expect(out).toContain("check: T-03 · external_issue I-09");
  });

  test("external markdown issues are read from the current worktree first, then the primary checkout", () => {
    const { repo, wt } = repoWithWorktree();
    const main = writeTicket(join(repo, ".jjx/issues"), "I-01.md", ticketFile("I-01"));
    expect(run(["next", "--external"], { cwd: wt }).out).toBe(`next: I-01 · L1 · feature · ${main}`);
    const here = writeTicket(join(wt, ".jjx/issues"), "I-02.md", ticketFile("I-02"));
    expect(run(["next", "--external"], { cwd: wt }).out).toBe(`next: I-02 · L1 · feature · ${here}`);
  });

  test("--external follows trackers.external.type: github reads issue JSON, linear exits 1", () => {
    const { repo } = repoWithExternal();
    mkdirSync(join(repo, ".jjx"), { recursive: true });
    writeFileSync(join(repo, ".jjx/config.toml"), '[trackers.external]\ntype = "github"\n');
    const json = JSON.stringify([{ number: 3, title: "Leaf", state: "OPEN", labels: [{ name: "L:2" }], updatedAt: "2026-01-01T00:00:00Z", body: "" }]);
    expect(run(["next", "--external"], { cwd: repo, stdin: json }).out).toBe("next: #3 · L2 · none · Leaf");

    writeFileSync(join(repo, ".jjx/config.toml"), '[trackers.external]\ntype = "linear"\n');
    const linear = run(["next", "--external"], { cwd: repo });
    expect(linear.code).toBe(1);
    expect(linear.err).toContain("not supported yet");
  });

  test("bad usage exits 1 with a usage line", () => {
    for (const args of [[], ["bogus"], ["next", "--nope"], ["stale", "--days", "x"], ["next", "--dir"], ["next", "--external", "--issues"]]) {
      const r = run(args);
      expect(r.code).toBe(1);
      expect(r.err).toContain("usage: bun tickets.ts");
    }
  });
});
