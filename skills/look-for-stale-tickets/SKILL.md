---
name: look-for-stale-tickets
description: Report stale or closable tickets, those with no change in 14 days or whose linked human issue is closed. Only reports; closing asks first. Reads the agent tracker; --human reads GitHub Issues. Use for /look-for-stale-tickets.
disable-model-invocation: true
---

`<jjx>` is the absolute path of the sibling `jjx` skill directory. If `<jjx>/scripts/tickets.ts` or `<jjx>/scripts/config.ts` is missing, tell the user to reinstall with `--skill '*'` and stop.

Run from the repo root. A ticket is **stale** when it has had no change in 14 days (`--days <n>` to change this), or **closable** when its linked human issue (`human_issue`) is closed. Tickets that are `done` or `skipped` are never reported.

The agent tracker reads the top-level tickets in `trackers.agent_dir`. To check a `map-this` map, run this skill with `--dir <agent_dir>/<slug>` (its decision tickets) or `--dir <agent_dir>/<slug>/leaves` (its drafted leaves), and pass it on to the script on every run below.

## 1. Find them

| Tracker | Command |
|---|---|
| Agent (default) | `bun <jjx>/scripts/tickets.ts stale [--dir <path>]` |
| GitHub (`--human`) | Fetch the issues, then pipe the JSON to `bun <jjx>/scripts/tickets.ts stale --issues` |

Agent tickets are gitignored, so the script counts days from each file's last modified time.

For `--human`, list every issue with `gh issue list --state all --limit 200 --json number,title,state,labels,updatedAt,body`. If exactly 200 come back, raise the limit and fetch again. Only issues with an `L:<n>` label count, and the days run from `updatedAt`. `--human` reports stale issues only.

The script prints `stale:`, `closable:`, and `check:` lines, then a `malformed:` line for each ticket file it could not read.

## 2. Check linked issues

The script cannot see GitHub. For each `check: <id> · human_issue <ref>` line, look up the issue (T3: `read_issue`; elsewhere `gh issue view <number> --json state`, with the number without `#`, plus `-R owner/repo` for an `owner/repo#12` ref; a full URL also works). Run the command again with `--closed <ref,...>`, listing every ref that is closed (`--closed ''` if none), and `--repo <owner/repo>` from `gh repo view --json nameWithOwner --jq .nameWithOwner`, so a bare `#12` means this repo's issue. Leave `--repo` out when that prints nothing. It then prints `closable:` lines in place of `check:` lines.

## 3. Report

Show a table of Ticket, Finding (stale for N days, or human issue closed), and Path. Add the `malformed:` lines below it. If there are no findings, say so in one line.

Only report. Do not edit a ticket or an issue. To close any of them, name each one and ask the user first; close only the ones they approve. For an agent ticket, closing sets `status` to `done` or `skipped`.
