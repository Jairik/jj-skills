import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const RISK_SCRIPT = join(import.meta.dir, "risk.ts");
const temps: string[] = [];

function git(cwd: string, args: string[]) {
  const r = Bun.spawnSync(["git", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr.toString()}`);
}

function writeFile(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function makeRepo(initialFiles: Record<string, string> = {}) {
  const base = mkdtempSync(join(tmpdir(), "jjx-risk-test-"));
  temps.push(base);
  const home = join(base, "home");
  const repo = join(base, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  git(repo, ["init", "-q"]);
  git(repo, ["config", "user.email", "test@example.com"]);
  git(repo, ["config", "user.name", "Test"]);

  const files = Object.keys(initialFiles).length
    ? initialFiles
    : {
        "src/math.ts": "function add(a: number, b: number) {\n  return a + b;\n}\n",
        "src/math.test.ts": "import { expect, test } from 'bun:test';\n",
      };
  for (const [rel, body] of Object.entries(files)) writeFile(join(repo, rel), body);
  git(repo, ["add", "."]);
  git(repo, ["commit", "-q", "-m", "init"]);
  return { home, repo };
}

function runRisk(cwd: string, home: string, args: string[]) {
  const r = Bun.spawnSync(["bun", RISK_SCRIPT, ...args], {
    cwd,
    env: { ...process.env, HOME: home },
  });
  return {
    exitCode: r.exitCode,
    stdout: r.stdout.toString().trim(),
    stderr: r.stderr.toString().trim(),
  };
}

afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

describe("risk.ts", () => {
  test("prints none on clean tree and safe changes with nearby tests", () => {
    const { home, repo } = makeRepo();

    expect(runRisk(repo, home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });

    writeFile(join(repo, "src/math.ts"), "function add(a: number, b: number) {\n  return a + b + 0;\n}\n");
    expect(runRisk(repo, home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });
    expect(runRisk(repo, home, ["--planned", "src/math.ts"])).toMatchObject({ exitCode: 0, stdout: "none" });
  });

  test("fires sensitive-path from bundled defaults and repo additions", () => {
    const { home, repo } = makeRepo({
      "README.md": "hi\n",
      ".jjx/config.toml": '[risk]\nsensitive = ["billing/**"]\n',
    });

    const planned = runRisk(repo, home, [
      "--planned",
      "db/migrations/001.sql",
      "src/auth/token.ts",
      "src/auth/token.test.ts",
      ".github/workflows/ci.yml",
      ".env.local",
      "billing/invoice.md",
    ]);
    expect(planned.exitCode).toBe(0);
    expect(planned.stdout).toContain(
      "sensitive-path: db/migrations/001.sql, src/auth/token.ts, src/auth/token.test.ts, .github/workflows/ci.yml, .env.local, billing/invoice.md",
    );
  });

  test("fires dependency on manifest and lockfile changes anywhere in repo", () => {
    const { home, repo } = makeRepo();
    writeFile(join(repo, "packages/web/package.json"), '{"name":"web"}\n');
    writeFile(join(repo, "bun.lockb"), "lock\n");

    const res = runRisk(repo, home, ["--diff"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain("dependency: bun.lockb, packages/web/package.json");
  });

  test("fires public-surface on public_api globs and added/removed export lines", () => {
    const { home, repo } = makeRepo({
      ".jjx/config.toml": '[risk]\npublic_api = ["api/**"]\n',
      "api/schema.json": "{}\n",
      "src/lib.ts": "const internal = 1;\n",
      "src/lib.test.ts": "// test\n",
    });

    // Planned matches public_api glob.
    const planned = runRisk(repo, home, ["--planned", "api/schema.json"]);
    expect(planned).toMatchObject({ exitCode: 0, stdout: "public-surface: api/schema.json" });

    // Diff detects added `export ` line in tracked source file and untracked source file.
    writeFile(join(repo, "src/lib.ts"), "export const internal = 1;\n");
    writeFile(join(repo, "src/extra.ts"), "export function greet() {}\n");
    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff.exitCode).toBe(0);
    expect(diff.stdout).toContain("public-surface: src/lib.ts, src/extra.ts");

    // Non-export change in a file with a deleted `-- ` comment does not false-trigger.
    const repo2 = makeRepo({
      "src/sql.ts": "// -- header\nconst x = 1;\n",
      "src/sql.test.ts": "// test\n",
    });
    writeFile(join(repo2.repo, "src/sql.ts"), "const x = 2;\n");
    expect(runRisk(repo2.repo, repo2.home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });
  });

  test("fires size on file count (--planned and --diff) and changed line count (--diff)", () => {
    const { home, repo } = makeRepo();

    const planned = runRisk(repo, home, [
      "--planned",
      "a.md",
      "b.md",
      "c.md",
      "d.md",
      "e.md",
      "f.md",
    ]);
    expect(planned).toMatchObject({ exitCode: 0, stdout: "size: 6 files > 5" });

    // >200 lines in a single untracked non-source file triggers line threshold.
    writeFile(join(repo, "big.txt"), Array.from({ length: 205 }, (_, i) => `line ${i}`).join("\n") + "\n");
    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff).toMatchObject({ exitCode: 0, stdout: "size: 205 lines > 200" });
  });

  test("fires deletion on deleted files in --diff (and skips no-tests for them)", () => {
    const { home, repo } = makeRepo({
      "src/old.ts": "const a = 1;\n",
      "src/keep.ts": "const b = 2;\n",
      "src/keep.test.ts": "// test\n",
    });

    unlinkSync(join(repo, "src/old.ts"));

    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff.exitCode).toBe(0);
    expect(diff.stdout).toBe("deletion: src/old.ts");
  });

  test("fires no-tests when no test file is in same dir, test subdir, or sibling test dir", () => {
    const { home, repo } = makeRepo({
      "orphan/solo.ts": "const a = 1;\n",
      "empty_dir/a.ts": "const b = 1;\n",
      "nested/pkg/c.ts": "const c = 1;\n",
      "nested/pkg/__tests__/c.spec.ts": "// spec\n",
      "pkg/mod/d.ts": "const d = 1;\n",
      "pkg/tests/d.test.ts": "// sibling tests dir\n",
    });
    // Empty __tests__ dir should not count as a test file.
    mkdirSync(join(repo, "empty_dir/__tests__"), { recursive: true });

    const planned = runRisk(repo, home, [
      "--planned",
      "orphan/solo.ts",
      "empty_dir/a.ts",
      "nested/pkg/c.ts",
      "pkg/mod/d.ts",
    ]);
    expect(planned).toMatchObject({ exitCode: 0, stdout: "no-tests: orphan/solo.ts, empty_dir/a.ts" });

    // Deleting the only nearby test while editing the source fires both deletion and no-tests.
    const repo2 = makeRepo();
    writeFile(join(repo2.repo, "src/math.ts"), "function add(a: number, b: number) {\n  return a + b + 1;\n}\n");
    unlinkSync(join(repo2.repo, "src/math.test.ts"));
    const diff = runRisk(repo2.repo, repo2.home, ["--diff"]);
    expect(diff.exitCode).toBe(0);
    expect(diff.stdout).toContain("deletion: src/math.test.ts");
    expect(diff.stdout).toContain("no-tests: src/math.ts");
  });

  test("supports --diff <base> and invocation from a subdirectory", () => {
    const { home, repo } = makeRepo();
    writeFile(join(repo, "src/math.ts"), "export function add(a: number, b: number) {\n  return a + b;\n}\n");
    git(repo, ["add", "."]);
    git(repo, ["commit", "-q", "-m", "export add"]);

    const fromSub = runRisk(join(repo, "src"), home, ["--diff", "HEAD~1"]);
    expect(fromSub).toMatchObject({ exitCode: 0, stdout: "public-surface: src/math.ts" });

    const plannedFromSub = runRisk(join(repo, "src"), home, ["--planned", "math.ts"]);
    expect(plannedFromSub).toMatchObject({ exitCode: 0, stdout: "none" });
  });

  test("regression 1: handles quoted, spaced, non-ASCII, and newline paths", () => {
    const { home, repo } = makeRepo({
      'auth/key"map.json': "{}\n",
      "component files/café lib.ts": "const x = 1;\n",
      "component files/café lib.test.ts": "// test\n",
      "auth/line\nbreak.json": "{}\n",
    });

    unlinkSync(join(repo, 'auth/key"map.json'));
    unlinkSync(join(repo, "auth/line\nbreak.json"));
    writeFile(join(repo, '.env"local'), Array.from({ length: 201 }, (_, i) => `K${i}=1`).join("\n") + "\n");
    writeFile(join(repo, "component files/café lib.ts"), "export const x = 1;\n");

    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff.exitCode).toBe(0);
    const lines = diff.stdout.split("\n");
    expect(lines.find((l) => l.startsWith("sensitive-path:"))).toContain('auth/key"map.json');
    expect(lines.find((l) => l.startsWith("sensitive-path:"))).toContain('.env"local');
    expect(lines.find((l) => l.startsWith("sensitive-path:"))).toContain("auth/line\\nbreak.json");
    expect(lines.find((l) => l.startsWith("public-surface:"))).toBe("public-surface: component files/café lib.ts");
    expect(lines.find((l) => l.startsWith("size:"))).toMatch(/20\d lines > 200/);
    expect(lines.every((l) => /^(sensitive-path|dependency|public-surface|size|deletion|no-tests): /.test(l))).toBe(true);
  });

  test("regression 2: --diff works in an unborn repo (no commits) and with a tracked file named HEAD", () => {
    const base = mkdtempSync(join(tmpdir(), "jjx-risk-unborn-"));
    temps.push(base);
    const home = join(base, "home");
    const repo = join(base, "repo");
    mkdirSync(home, { recursive: true });
    mkdirSync(repo, { recursive: true });
    git(repo, ["init", "-q"]);
    git(repo, ["config", "user.email", "test@example.com"]);
    git(repo, ["config", "user.name", "Test"]);

    expect(runRisk(repo, home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });

    writeFile(join(repo, "HEAD"), "v1\n");
    writeFile(join(repo, "src/app.ts"), "export const a = 1;\n");
    writeFile(join(repo, "src/app.test.ts"), "// test\n");
    git(repo, ["add", "HEAD", "src/app.ts", "src/app.test.ts"]);
    const unborn = runRisk(repo, home, ["--diff"]);
    expect(unborn).toMatchObject({ exitCode: 0, stdout: "public-surface: src/app.ts" });

    // Commit the file literally named HEAD, then modify it and diff against default HEAD and explicit HEAD.
    git(repo, ["commit", "-q", "-m", "init"]);
    writeFile(join(repo, "HEAD"), "v2\n");
    expect(runRisk(repo, home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });
    expect(runRisk(repo, home, ["--diff", "HEAD"])).toMatchObject({ exitCode: 0, stdout: "none" });
  });

  test("regression 3: detects export{x}, indented export, and CommonJS exports", () => {
    const { home, repo } = makeRepo({
      "src/a.ts": "const x = 1;\n",
      "src/b.ts": "namespace N {\n  const y = 1;\n}\n",
      "src/c.js": "const c = 1;\n",
      "src/d.js": "const d = 1;\n",
      "src/safe.ts": "const exported = 1;\n",
      "src/a.test.ts": "// test\n",
    });

    writeFile(join(repo, "src/a.ts"), "const x = 1;\nexport{x};\n");
    writeFile(join(repo, "src/b.ts"), "namespace N {\n  export const y = 1;\n}\n");
    writeFile(join(repo, "src/c.js"), "module.exports = { c: 1 };\n");
    writeFile(join(repo, "src/d.js"), "  exports.d = 1;\n");
    writeFile(join(repo, "src/safe.ts"), "const exported = 2;\nfunction exporting() {}\nconst exports_x = 1;\n");
    writeFile(join(repo, "src/untracked.js"), "  module.exports = 42;\n");

    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff.exitCode).toBe(0);
    expect(diff.stdout.split("\n")[0]).toBe("public-surface: src/a.ts, src/b.ts, src/c.js, src/d.js, src/untracked.js");
    expect(diff.stdout).not.toContain("src/safe.ts");
  });

  test("regression 4: accurate test-file predicate and nearby-test discovery", () => {
    const { home, repo } = makeRepo({
      "src/inspector.ts": "const i = 1;\n",
      "src/app.ts": "const a = 1;\n",
      "service/specification.md": "# spec\n",
      "service/handler.ts": "const h = 1;\n",
      "sub/handler.ts": "const h = 1;\n",
      "sub/test/handler.test.ts": "// test\n",
      "pkg/index.ts": "const p = 1;\n",
      "pkg/src/impl.ts": "const p = 1;\n",
      "pkg/tests/behavior.ts": "// behavioral suite\n",
      "py/calc.py": "x = 1\n",
      "py/test_calc.py": "def test_x(): pass\n",
      "go/calc.go": "package calc\n",
      "go/calc_test.go": "package calc\n",
      "docs_only/app.ts": "const a = 1;\n",
      "docs_only/tests/README.md": "not code\n",
    });

    const planned = runRisk(repo, home, [
      "--planned",
      "src/inspector.ts",
      "src/app.ts",
      "service/handler.ts",
      "sub/handler.ts",
      "pkg/index.ts",
      "pkg/src/impl.ts",
      "py/calc.py",
      "go/calc.go",
      "docs_only/app.ts",
    ]);
    expect(planned.exitCode).toBe(0);
    expect(planned.stdout).toContain("no-tests: src/inspector.ts, src/app.ts, service/handler.ts, docs_only/app.ts");
  });

  test("regression 5: renames use -M (not deletion, no 2x lines, checks both paths) and planned paths dedupe", () => {
    const body = Array.from({ length: 150 }, (_, i) => `const v${i} = ${i};`).join("\n") + "\n";
    const { home, repo } = makeRepo({
      "src/big.ts": body,
      "src/big.test.ts": "// test\n",
      "auth/token.ts": "const t = 1;\n",
      "auth/token.test.ts": "// test\n",
    });

    // Pure rename of 150-line file: 0 changed lines, not a deletion.
    git(repo, ["mv", "src/big.ts", "src/big2.ts"]);
    expect(runRisk(repo, home, ["--diff"])).toMatchObject({ exitCode: 0, stdout: "none" });

    // Rename out of sensitive dir checks both old and new paths against globs, still not a deletion.
    git(repo, ["mv", "auth/token.ts", "src/token.ts"]);
    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff).toMatchObject({ exitCode: 0, stdout: "sensitive-path: auth/token.ts" });

    // Planned duplicate paths normalize and dedupe (5 unique files <= max_files 5).
    const planned = runRisk(repo, home, ["--planned", "./a.md", "a.md", "sub/../a.md", "b.md", "c.md", "d.md", "e.md"]);
    expect(planned).toMatchObject({ exitCode: 0, stdout: "none" });
  });

  test("regression 7: untracked symlinks count as 1 line without scanning target", () => {
    const big = "export const leaked = 1;\n" + Array.from({ length: 250 }, (_, i) => `const x${i} = ${i};`).join("\n") + "\n";
    const { home, repo } = makeRepo({
      "lib/target.ts": big,
      "lib/target.test.ts": "// test\n",
      "src/keep.test.ts": "// test\n",
    });

    symlinkSync(join(repo, "lib/target.ts"), join(repo, "src/link.ts"));
    symlinkSync(join(repo, "does-not-exist.ts"), join(repo, "dangling.txt"));

    const diff = runRisk(repo, home, ["--diff"]);
    expect(diff).toMatchObject({ exitCode: 0, stdout: "none" });
  });
});
