---
name: get-next-ticket
description: Show the next ready, unblocked ticket and ask whether to start it with /jjx at its stored level, or with /map-this if it is a decision ticket. Reads the internal tracker; --external reads the external one (markdown or GitHub Issues). Use for /get-next-ticket.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/tickets.ts` or `<jjx>/scripts/config.ts` is missing, tell the user to reinstall with `--skill '*'` and stop.

Run from the repo root. The next ticket is the one with `status: ready`, every `blocked_by` item `done`, and the lowest id.

The internal tracker reads the top-level tickets in `trackers.internal.dir`. To work through a `map-this` map, run this skill with `--dir <internal.dir>/<slug>` (its decision tickets) or `--dir <internal.dir>/<slug>/leaves` (its drafted leaves) and pass it on to the script; each folder has its own ids.

Run `bun <jjx>/scripts/config.ts`. On exit 2, follow the sibling `setup-jjx` skill first, then resume.

## 1. Find it

| Tracker | Command |
|---|---|
| Internal (default) | `bun <jjx>/scripts/tickets.ts next [--dir <path>]` |
| External, `markdown` (`--external`) | `bun <jjx>/scripts/tickets.ts next --external` |
| External, `github` (`--external`) | Fetch the issues, then pipe the JSON to `bun <jjx>/scripts/tickets.ts next --external` |
| External, `linear` (`--external`) | Not supported yet: say so and stop |

For an external `github` tracker, list every issue, closed ones too, with `gh issue list --state all --limit 200 --json number,title,state,labels,updatedAt,body`. If exactly 200 come back, raise the limit and fetch again, or a blocker past the cutoff shows as `missing`. Only issues with an `L:<n>` label can be offered as next, so the parent map issue is skipped. A blocker's state (open or closed) comes from this same list, labelled or not.

Then, for each open `L:<n>` issue, fetch its native blockers with `gh api --paginate repos/{owner}/{repo}/issues/<n>/dependencies/blocked_by --jq '.[].number'` and collect every number it prints (one per line, across all pages). When there are any, add them to that issue's JSON as `blockedBy` before piping. The script merges `blockedBy` with the issue's `Blocked by #N` body lines, so keep the body as it is.

The script prints `next: <id> · L<N> · <playbook> · <path or title>` (`type:<type>` in place of `L<N> · <playbook>` for a decision ticket), then a `blocked:` line for each ready ticket still waiting, then a `malformed:` line for each ticket file it could not read. Tell the user about any `malformed:` lines.

## 2. Show it

If the line says `none ready`, show the `blocked:` lines and stop.

Otherwise show the ticket: read the file at the printed path, or the issue with `read_issue` (elsewhere `gh issue view <n>`). Show its title, level, playbook, what to build, and its checks. A decision ticket has no level or playbook: show its type and its question.

## 3. Start it

If the ticket has a `type` (a `map-this` decision ticket), ask "continue with `/map-this`?" If yes, check it is still next (below), then follow the sibling `map-this` skill's `### Work through the map` on this ticket, in its map. Do not use `/jjx`: a decision ticket has no stored level or playbook.

Otherwise ask "start with `/jjx`?" If yes, check it is still next (below), then follow the sibling `jjx` skill on the ticket at the level and playbook it stores. In `## 1. Classify`, keep the stored level and playbook instead of reclassifying, but still load the config and any project playbooks. For a markdown ticket, put `Source ticket: <absolute path to the ticket>` in the prompt you hand to `/jjx`.

**Check it is still next.** Another session may claim the ticket while the user decides. Before handing off, run section 1's command again (for an external `github` tracker, refetch the issue and its blockers) and reread the ticket. Confirm it is still `ready` and unblocked. If not, say so and show the new next ticket instead (section 2). If it is, claim a markdown ticket by setting its `status` to `in-progress` before you hand off.
