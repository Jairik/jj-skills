import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { buildIndex, PLAYBOOKS } from "./index-playbooks.ts";

const BUNDLED_DIR = join(import.meta.dir, "../playbooks");

function seedBundledFiles(dir: string) {
  for (const entry of PLAYBOOKS) {
    writeFileSync(join(dir, `${entry.name}.md`), `### ${entry.name}\n`);
  }
}

describe("buildIndex", () => {
  test("lists all 22 bundled playbooks in catalog order with Task first and Lifecycle second", () => {
    const taskNames = PLAYBOOKS.filter((p) => p.group === "task").map((p) => p.name);
    const lifecycleNames = PLAYBOOKS.filter((p) => p.group === "lifecycle").map((p) => p.name);
    expect(PLAYBOOKS.length).toBe(22);
    expect(new Set(PLAYBOOKS.map((p) => p.name)).size).toBe(22);

    const diskStems = readdirSync(BUNDLED_DIR)
      .filter((f) => f.endsWith(".md") && f !== "INDEX.md" && f !== "README.md")
      .map((f) => basename(f, ".md"))
      .sort();
    expect(diskStems).toEqual(PLAYBOOKS.map((p) => p.name).sort());

    const output = buildIndex(BUNDLED_DIR);
    const taskHeader = output.indexOf("## Task");
    const lifecycleHeader = output.indexOf("## Lifecycle");
    expect(taskHeader).toBeGreaterThan(-1);
    expect(lifecycleHeader).toBeGreaterThan(taskHeader);

    const taskLines = output.slice(taskHeader, lifecycleHeader).split("\n").filter((l) => l.startsWith("- "));
    const lifecycleLines = output.slice(lifecycleHeader).split("\n").filter((l) => l.startsWith("- "));

    expect(taskLines.map((l) => l.slice(2, l.indexOf(":")))).toEqual(taskNames);
    expect(lifecycleLines.map((l) => l.slice(2, l.indexOf(":")))).toEqual(lifecycleNames);
    for (const line of [...taskLines, ...lifecycleLines]) {
      expect(line).toMatch(/^- [a-z0-9-]+: \S+/);
    }

    expect(readFileSync(join(BUNDLED_DIR, "INDEX.md"), "utf8")).toBe(output);
  });

  test("indexes only bundled playbooks and ignores non-bundled files including constructor.md", () => {
    const dir = mkdtempSync(join(tmpdir(), "jjx-index-"));
    try {
      seedBundledFiles(dir);
      writeFileSync(join(dir, "LICENSE"), "MIT\n");
      writeFileSync(join(dir, "INDEX.md"), "stale\n");
      writeFileSync(join(dir, "README.md"), "# readme\n");
      writeFileSync(join(dir, "constructor.md"), "---\nwhen: >-\n  folded block\n---\n");
      writeFileSync(join(dir, "custom.md"), "---\nwhen: Custom repo playbook\n---\n### Custom\n");

      const output = buildIndex(dir);
      const lines = output.split("\n").filter((l) => l.startsWith("- "));
      expect(lines.length).toBe(22);
      expect(output).not.toContain("constructor");
      expect(output).not.toContain("custom:");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("throws when a bundled playbook is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "jjx-index-missing-"));
    try {
      writeFileSync(join(dir, "bug-fix.md"), "### Bug fix\n");
      expect(() => buildIndex(dir)).toThrow(/Missing bundled playbook/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("CLI regenerates INDEX.md in the target directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "jjx-index-cli-"));
    try {
      seedBundledFiles(dir);

      const proc = Bun.spawnSync(["bun", join(import.meta.dir, "index-playbooks.ts"), dir]);
      expect(proc.exitCode).toBe(0);

      const generated = readFileSync(join(dir, "INDEX.md"), "utf8");
      expect(generated).toBe(buildIndex(dir));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
