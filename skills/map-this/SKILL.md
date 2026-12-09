---
name: map-this
description: Map work too big for L3 as decision tickets in the internal tracker, resolve them one at a time, then publish the actionable map to the external tracker. Use for /map-this.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/SKILL.md`, `<jjx>/scripts/config.ts`, `<jjx>/playbooks/INDEX.md`, or `<jjx>/templates/ticket.md` is missing, tell the user to reinstall with `--skill '*'` and stop.

From the repo root, run `bun <jjx>/scripts/config.ts` for `trackers.external`, `trackers.internal.dir`, and `roles`. On exit 2, tell the user to run `/setup-jjx` and stop.

A loose idea has arrived, too big for L3, and wrapped in fog: the way from here to the **destination** isn't visible yet. Wayfinding is about finding that way, not charging at the destination. This skill charts the way as a **shared map** in the internal tracker, works its **decision tickets** (questions whose resolution is a decision, not slices of a build to execute) one at a time until the route is clear.

The destination varies per effort, and naming it is the first act of charting: it shapes every ticket. It might be a spec to hand off and iterate on, a decision to lock before planning starts, or a change made in place like a data-structure migration. The map is domain-agnostic: engineering work, course content, whatever fits the shape.

## Plan, don't do

Wayfinder is **planning** by default: each ticket resolves a decision, and the map is done when the way is clear, with nothing left to decide before someone goes and does the thing. The pull to just do the work is usually the signal you've reached the edge of the map and it's time to hand off. An effort can override this in its **Notes**, carrying execution into the map itself, but absent that, produce decisions, not deliverables.

## Refer by name

Every map and ticket has a **name**: its title. In everything the human reads (narration, the map's Decisions-so-far), refer to it by that name, never by a bare id, number, or slug. A wall of `#42, #43, #44` is illegible; names read at a glance. The id and URL don't vanish; a name wraps its link, but they ride _inside_ the name, never stand in for it.

## The Map

The map is a single file, `<trackers.internal.dir>/<slug>/map.md` in the primary checkout, the canonical artifact. Its tickets are the files beside it.

The map is an **index**, not a store. It lists the decisions made and points at the tickets that hold their detail; a decision lives in exactly one place, its ticket, so the map never restates it, only gists it and links.

| Operation | In the internal tracker |
|---|---|
| Child ticket | `<slug>/T-NN.md`; ids unique within the map |
| Blocking | the ticket's `blocked_by` |
| Claim | `status: in-progress` |
| Frontier | `status: ready`, every `blocked_by` ticket `done` |
| Close | `status: done` with an `## Answer`; `status: skipped` for out of scope |
| Type | the ticket's `type` |

### The map body

The whole map at low resolution, loaded once per session. Open tickets are **not** listed: they are the `ready` and `in-progress` ticket files, found by their `status`.

```markdown
## Destination

<what reaching the end of this map looks like: the spec, decision, or change this effort is finding its way to. One or two lines; every session orients to it before choosing a ticket.>

## Notes

<domain; skills every session should consult; standing preferences for this effort>

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [<closed ticket title>](T-NN.md): <one-line gist of the answer>

## Not yet specified

<!-- see "Fog of war": in-scope fog you can't ticket yet; graduates as the frontier advances -->

## Out of scope

<!-- see "Out of scope": work ruled beyond the destination; closed, never graduates -->
```

### Tickets

Each ticket is a file beside the map; its `id` is its identity. Its body is the question, sized to one 100K token agent session:

```markdown
---
id: T-01
type: grilling        # research | prototype | grilling | task
status: ready         # ready | in-progress | done | skipped
blocked_by: []
---

# T-01: <Ticket title>

## Question

<the decision or investigation this ticket resolves>
```

A session **claims** a ticket by setting `status: in-progress`, **first**, before any work, so concurrent sessions skip it. That status _is_ the claim: a `ready` ticket is unclaimed.

A ticket is **unblocked** when every ticket blocking it is `done`; the **frontier** is the `ready`, unblocked children, the edge of the known.

The answer isn't part of the body; it's recorded on resolution as an `## Answer` (see [Work through the map](#work-through-the-map)). Assets created while resolving a ticket are saved under `<slug>/assets/` and linked from the ticket, not pasted in.

## Ticket Types

Every ticket is either **HITL** (human in the loop, worked _with_ a human who speaks for themselves) or **AFK**, driven by the agent alone. A HITL ticket only resolves through that live exchange; the agent never stands in for the human's side of it (a grilling agent that answers its own questions has broken this).

- **Research** (AFK): Reading documentation, third-party APIs, or local resources like knowledge bases to surface a fact a decision waits on. Resolved by a subagent that calls the Skill tool with "research". Use when knowledge outside the current working directory is required.
- **Prototype** (HITL): Raise the fidelity of the discussion by making a cheap, rough, concrete artifact to react to (an outline, a rough take, a stub, or UI/logic code) by calling the Skill tool with "prototype". Links the prototype as an asset. Use when "how should it look" or "how should it behave" is the key question.
- **Grilling** (HITL): Conversation. The default case. Always call the Skill tool twice, for "grilling" and "domain-modeling".
- **Task** (HITL or AFK): Manual work that must happen before a _decision_ can be made: nothing to decide, prototype, or research, but the discussion is blocked until it's done. Signing up for a service so its API can be judged, provisioning access, moving data so its shape can be seen. This is the one type that _does_ rather than decides, and it earns its place by unblocking a decision, not by delivering the destination. The agent drives it alone where it can (AFK); otherwise it hands the human a precise checklist (HITL). Resolved when the work is done; the answer records what was done and any resulting facts (credentials location, new URLs, row counts) later tickets depend on.

## Fog of war

The map is _deliberately_ incomplete: don't chart what you can't yet see. Beyond the live tickets lies the **fog of war**: the dim view of decisions and investigations you can tell are coming but can't yet pin down, because they hang on questions still open. Resolving a ticket clears the fog ahead of it, graduating whatever's now specifiable into fresh tickets, one at a time, until the way to the destination is clear and no tickets remain.

The map's **Not yet specified** section is where that dim view is written down: the suspected question, the area to revisit later. It's the undiscovered frontier _toward_ the destination: everything here is in scope, just not sharp enough to ticket. Write as loosely or as fully as the view allows; it doubles as a signpost for collaborators reading where the effort is headed.

**Fog or ticket?** The test is whether you can state the question precisely now, _not_ whether you can answer it now.

- **Ticket when** the question is already sharp, even if it's blocked and you can't act on it yet.
- **Not yet specified when** you can't yet phrase it that sharply. Don't pre-slice the fog into ticket-sized pieces: it's coarser than a ticket, and one patch may graduate into several tickets, or none, once the frontier reaches it.

**Not yet specified** excludes what's already decided (Decisions so far), what's already a live ticket, and what's out of scope (the next section).

## Out of scope

Fog only ever gathers _toward_ the destination. The destination fixes the scope, so work beyond it is **out of scope**: it isn't fog, and it doesn't belong in **Not yet specified**. It gets its own **Out of scope** section on the map: work you've consciously ruled out of _this_ effort. Scope, not sharpness, lands it here.

Out-of-scope work never graduates (the frontier stops at the destination), so it returns only if the destination is redrawn, and then as a fresh effort, not a resumption.

Ruling something out of scope is a scoping act, not a step on the route. When a ticket that already exists turns out to sit past the destination (mis-scoped in while charting, or exposed by a resolution), **skip it** (a skipped ticket is unambiguously off the frontier) and leave one line in the **Out of scope** section: the gist plus why it's out of scope, linking the skipped ticket. It stays out of **Decisions so far**, which records the route actually walked; a scope boundary isn't a step on it.

## Invocation

Two modes. Either way, **never resolve more than one ticket per session**, with the exception of research tickets.

### Chart the map

User invokes with a loose idea.

1. **Name the destination.** Call the Skill tool twice, for "grilling" and "domain-modeling", to pin down what this map is finding its way to: the spec, decision, or change. The destination fixes the scope, so it's settled first.
2. **Map the frontier.** Grill again, **breadth-first** this time: fan out across the whole space rather than deep on any one thread, surfacing the open decisions and the first steps takeable now. Grill only at this top level (goals, boundaries, the split); detail belongs in tickets, and each leaf later gets its own grilling in `/jjx`. **If this surfaces no fog** (the way to the destination is already clear, the whole journey small enough for one session), you don't need a map. Stop and ask the user how they'd like to proceed.
3. **Create the map** (`<slug>/map.md`): Destination and Notes filled in, Decisions-so-far empty, the fog sketched into **Not yet specified**.
4. **Create the tickets you can specify now** as files beside the map. Assign `T-NN` ids in dependency order (blockers first) and use them in `blocked_by`. Wiring sorts them into the frontier and the blocked; everything you can't yet specify stays in the fog: the **Not yet specified** section. Print every assumption, tagged `stated` (the user said it), `code` (`path:line`), or `guess` (neither).
5. **Fire the research subagents.** For each `research` ticket you just created, spin up a subagent with a fresh context window that calls the Skill tool with "research" to resolve it in parallel, on the `worker` model (see Models in `<jjx>/SKILL.md`), saving its findings under `<slug>/assets/` with a context pointer from the ticket. The session that fired it records each resolution: the `## Answer`, `status: done`, and a line in Decisions so far.
6. Stop: charting is one session's work; it hand-resolves nothing. Tell the user they can walk the map's tickets with `/get-next-ticket --dir <internal.dir>/<slug>`.

### Work through the map

User invokes with a map (path or slug). A ticket is **optional**: without one, you pick the next decision, not the user.

1. Load the **map**: the low-res view, not every ticket body.
2. Choose the ticket. If the user named one, use it. Otherwise take the first frontier ticket in order. **Claim it**: set `status: in-progress` before any work.
3. Resolve it as the type its `type` names (see [Ticket Types](#ticket-types)). Read the `type`, not just the body: the body never states the type. **Zoom as needed**: read the full body of any related or closed ticket on demand; call the Skill tool for whichever skills the `## Notes` block names. If in doubt, call the Skill tool twice, for "grilling" and "domain-modeling".
4. Record the resolution: write the answer as an `## Answer` in the ticket, set `status: done`, and **append a context pointer** to the map's Decisions-so-far.
5. Add newly-surfaced tickets; graduate any fog the answer has made specifiable, clearing each graduated patch from **Not yet specified** so it lives only as its new ticket. If the answer reveals that a ticket (this one or another) sits beyond the destination, **rule it out of scope** rather than resolving it on the route. If the decision invalidates other parts of the map, update or delete those tickets (ask before deleting).
6. When no ticket is open and **Not yet specified** is empty, the way is clear: continue to [Publish the map](#publish-the-map).

While resolving any ticket, irreversible or outward-facing actions (signing up, paying, provisioning access, pushing, posting) ask the user first.

The user may run unblocked tickets in parallel, so expect other sessions to be editing the map's files concurrently.

## Publish the map

The actionable part of the map goes to the external tracker (`trackers.external.type`). Decision tickets and assets stay in the internal tracker.

1. **Draft the leaves**, one file per actionable leaf in `<slug>/leaves/`, from `<jjx>/templates/ticket.md`. Continue the map's numbering: each leaf's `id` is the next unused `T-NN` in the map folder, so it never repeats a decision ticket's. Set `level`, `playbook` (a `Task` playbook from `<jjx>/playbooks/INDEX.md`, or `none`), and `blocked_by` as `break-this-shi` does (its step 3). A leaf bigger than L3 isn't a leaf: split it or chart it further. Leave `checks` as `manual`; the leaf's own `/jjx` run picks real ones. Agent tickets are gitignored, so quote the decisions a leaf depends on in its body instead of linking them.
2. **Show the full map and ask.** In one message: the parent issue's title (from the map's Destination) and body (the map body), then a table of the leaves (title, level, playbook, blocked by) and each leaf's body. Creating issues is outward-facing: create nothing until the user says yes. The `T-NN.md` files are gitignored, so in the body keep each decision's name and gist and drop the file links, and drop **Not yet specified** and **Out of scope** when empty.
3. **Create in the external tracker.**

   If `trackers.external.type` is `markdown`, write files to `trackers.external.dir` (in the current checkout when the repo commits jjx config, `setup-jjx` option B or C; else in the primary checkout), a flat folder whose ids `I-NN` count up across every map. The parent is an `I-NN.md` with the ticket frontmatter but no `level` or `playbook` (so it is never offered as next) and the map body. Each leaf becomes the next unused `I-NN.md`: its `blocked_by` rewritten to `I-NN` ids, and a `Part of I-NN` line under its title. Labels have no markdown form: `level` and `playbook` are the frontmatter fields.

   If it is `github`: one parent "map" issue, one **native sub-issue** per leaf, each labelled `L:<n>` and `playbook:<name>` (no playbook label when `none`; create a missing label first). Create every issue first, then wire in a **second pass**: attach sub-issues, set native blocking, and write cross-references with real ids (a placeholder `#<n>` auto-links to an unrelated issue).

   ```bash
   gh label create <label> --force
   gh issue create --title "<title>" --body "<body>" --label "<label>"   # in T3, `create_issue` if available
   # <id> is the issue's numeric id (gh api repos/{owner}/{repo}/issues/<n> --jq .id), not its number
   gh api repos/{owner}/{repo}/issues/<parent number>/sub_issues -F sub_issue_id=<leaf id>
   gh api repos/{owner}/{repo}/issues/<leaf number>/dependencies/blocked_by -F issue_id=<blocker id>
   ```

   If it is `linear`, make the same shape with the Linear MCP tools: a parent issue, a sub-issue per leaf, the same labels, blocking as relations. With no Linear tools, say so and leave the leaves in `<slug>/leaves/`. If a native call fails, fall back to a task list in the parent body and `Blocked by` lines in the leaf bodies, and tell the user.
4. Set each leaf's `external_issue` to its `I-NN` id or URL and note the parent's link at the top of `map.md`. Return the parent's link by name. Each leaf later runs through `/jjx` at its own level.
