import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CONFIG_SCRIPT = join(import.meta.dir, "config.ts");
const temps: string[] = [];

function makeTempEnv(initGit = true) {
  const base = mkdtempSync(join(tmpdir(), "jjx-config-test-"));
  temps.push(base);
  const home = join(base, "home");
  const repo = join(base, "repo");
  mkdirSync(home, { recursive: true });
  mkdirSync(repo, { recursive: true });
  if (initGit) {
    const r = Bun.spawnSync(["git", "init", "-q"], { cwd: repo });
    if (r.exitCode !== 0) throw new Error(`git init failed: ${r.stderr.toString()}`);
  }
  return { home, repo };
}

function writeFile(path: string, content: string) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

function runConfig(cwd: string, home: string, args: string[] = []) {
  const r = Bun.spawnSync(["bun", CONFIG_SCRIPT, ...args], {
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

describe("config.ts", () => {
  test("exits 2 with setup hint when neither global nor repo config exists", () => {
    const { home, repo } = makeTempEnv();
    const res = runConfig(repo, home);
    expect(res.exitCode).toBe(2);
    expect(res.stdout).toBe("no config: run /setup-jjx");
  });

  test("reads the main checkout's repo config from a linked worktree", () => {
    const { home, repo } = makeTempEnv();
    const git = (...a: string[]) => Bun.spawnSync(["git", ...a], { cwd: repo });
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "i");
    writeFile(join(repo, ".jjx/config.toml"), `[checks]\ntest = "echo hi"\n`);
    const wt = join(repo, "../wt");
    expect(git("worktree", "add", "-q", wt).exitCode).toBe(0);
    const res = runConfig(wt, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain(`checks.test = "echo hi"  # repo`);
  });

  test("merges bundled < global < repo with --sources provenance and appends repo risk arrays", () => {
    const { home, repo } = makeTempEnv();
    writeFile(
      join(home, ".config/jjx/config.toml"),
      `
[roles]
worker = "codex/gpt-5@medium"
reviewer = "claudeAgent/claude-opus-5-5@max"

[levels.0]
deslop_lines = 60

[risk]
sensitive = ["**/secrets/**"]
max_files = 8
`,
    );
    writeFile(
      join(repo, ".jjx/config.toml"),
      `
[roles]
worker = "claudeAgent/claude-sonnet-5-5@low"

[checks]
test = "bun test"

[risk]
sensitive = ["**/secrets/**", "billing/**"]
dependency = ["uv.lock"]
public_api = ["src/index.ts"]
max_files = 10
`,
    );

    const res = runConfig(repo, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    const lines = res.stdout.split("\n");

    expect(lines).toContain('roles.orchestrator = "claudeAgent/claude-opus-5-5@high"  # bundled');
    expect(lines).toContain('roles.reviewer = "claudeAgent/claude-opus-5-5@max"  # global');
    expect(lines).toContain('roles.worker = "claudeAgent/claude-sonnet-5-5@low"  # repo');
    expect(lines).toContain("levels.0.deslop_lines = 60  # global");
    expect(lines).toContain('checks.test = "bun test"  # repo');
    expect(lines).toContain('checks.lint = ""  # bundled');

    // Repo risk arrays concatenate as supplied (no dedupe) and report the last contributing layer.
    expect(lines).toContain('risk.sensitive = ["**/secrets/**","**/secrets/**","billing/**"]  # repo');
    expect(lines).toContain(
      'risk.dependency = ["package.json","*.lock","bun.lockb","pnpm-lock.yaml","package-lock.json","Cargo.toml","go.mod","go.sum","pyproject.toml","requirements*.txt","uv.lock"]  # repo',
    );
    expect(lines).toContain('risk.public_api = ["src/index.ts"]  # repo');
    expect(lines).toContain("risk.max_files = 10  # repo");
    expect(lines).toContain("risk.max_lines = 200  # bundled");
  });

  test("--sources stays within bundled|global|repo|local and preserves duplicate array entries", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(home, ".config/jjx/config.toml"), '[risk]\nsensitive = ["a/**", "a/**"]\n');
    writeFile(join(repo, ".jjx/config.toml"), '[risk]\nsensitive = ["a/**"]\ndependency = []\n');

    const res = runConfig(repo, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    const all = res.stdout.split("\n");
    const header = all.filter((l) => l.startsWith("# "));
    expect(header.map((l) => l.split(":")[0])).toEqual(["# bundled", "# global", "# repo"]);
    const lines = all.filter((l) => !l.startsWith("# "));
    for (const line of lines) expect(line).toMatch(/ {2}# (bundled|global|repo|local)$/);
    expect(lines).toContain('risk.sensitive = ["a/**","a/**","a/**"]  # repo');
    expect(lines.find((l) => l.startsWith("risk.dependency = "))).toMatch(/ {2}# bundled$/);
  });

  test("slices output to shared keys plus matching levels.N with --level", () => {
    const { home, repo } = makeTempEnv();
    writeFile(
      join(repo, ".jjx/config.toml"),
      `
[levels.2]
interrogate = 2
`,
    );

    const l0 = runConfig(repo, home, ["--level", "0"]);
    expect(l0.exitCode).toBe(0);
    expect(l0.stdout).toContain("levels.0.deslop_lines = 40");
    expect(l0.stdout).not.toContain("levels.1.");
    expect(l0.stdout).not.toContain("levels.2.");
    expect(l0.stdout).toContain("roles.worker =");

    const l1 = runConfig(repo, home, ["--level", "1"]);
    expect(l1.exitCode).toBe(0);
    expect(l1.stdout).not.toContain("levels.0.");
    expect(l1.stdout).not.toContain("levels.2.");

    const l2 = runConfig(repo, home, ["--level", "2", "--sources"]);
    expect(l2.exitCode).toBe(0);
    expect(l2.stdout).toContain("levels.2.interrogate = 2  # repo");
    expect(l2.stdout).not.toContain("levels.0.");
    expect(l2.stdout).not.toContain("levels.1.");
  });

  test("a list-valued roles.reviewer replaces the bundled string and prints back as a list", () => {
    const { home, repo } = makeTempEnv();
    writeFile(
      join(home, ".config/jjx/config.toml"),
      '[roles]\nreviewer = ["codex/gpt-6.2-sol@high", "antigravity/gemini-4-neon@high"]\n',
    );

    const res = runConfig(repo, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    expect(res.stdout.split("\n")).toContain(
      'roles.reviewer = ["codex/gpt-6.2-sol@high","antigravity/gemini-4-neon@high"]  # global',
    );

    // The printed line must parse back to the same list (what a skill reading it sees).
    const line = res.stdout.split("\n").find((l) => l.startsWith("roles.reviewer = "))!;
    const value = line.slice("roles.reviewer = ".length).replace(/ {2}# global$/, "");
    expect(JSON.parse(value)).toEqual(["codex/gpt-6.2-sol@high", "antigravity/gemini-4-neon@high"]);
  });

  test("`inherit` is a valid role model, alone or inside the reviewer list", () => {
    const { home, repo } = makeTempEnv();
    writeFile(
      join(home, ".config/jjx/config.toml"),
      '[roles]\nworker = "inherit"\nreviewer = ["inherit", "codex/gpt-6.2-sol@high"]\n',
    );

    const res = runConfig(repo, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    const lines = res.stdout.split("\n");
    expect(lines).toContain('roles.worker = "inherit"  # global');
    expect(lines).toContain('roles.reviewer = ["inherit","codex/gpt-6.2-sol@high"]  # global');
  });

  test("works from a repo subdirectory and outside any git repo (global only)", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(repo, ".jjx/config.toml"), `[checks]\ntest = "bun test"\n`);
    const nested = join(repo, "packages/app/src");
    mkdirSync(nested, { recursive: true });

    const fromSub = runConfig(nested, home);
    expect(fromSub.exitCode).toBe(0);
    expect(fromSub.stdout).toContain('checks.test = "bun test"');

    const nonGit = makeTempEnv(false);
    writeFile(join(nonGit.home, ".config/jjx/config.toml"), `[prototype]\nworkers = 3\n`);
    const outside = runConfig(nonGit.repo, nonGit.home, ["--sources"]);
    expect(outside.exitCode).toBe(0);
    expect(outside.stdout).toContain("prototype.workers = 3  # global");
  });

  test("local.toml overrides repo and appends risk arrays; a committed jjx.toml is the repo layer", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(repo, "jjx.toml"), '[roles]\nworker = "a/b@low"\n[risk]\nsensitive = ["x/**"]\n');
    writeFile(join(repo, ".jjx/local.toml"), '[roles]\nworker = "inherit"\n[risk]\nsensitive = ["y/**"]\n');

    const res = runConfig(repo, home, ["--sources"]);
    expect(res.exitCode).toBe(0);
    const lines = res.stdout.split("\n");
    expect(lines).toContain(`# repo: ${join(repo, "jjx.toml")}`);
    expect(lines).toContain('roles.worker = "inherit"  # local');
    expect(lines.find((l) => l.startsWith("risk.sensitive = "))).toMatch(/"x\/\*\*","y\/\*\*"\] {2}# local$/);
  });

  test("both .jjx/config.toml and jjx.toml in one checkout is an error", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(repo, "jjx.toml"), "[roles]\n");
    writeFile(join(repo, ".jjx/config.toml"), "[roles]\n");
    const res = runConfig(repo, home);
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain("keep one");
  });

  test("a worktree reads its own committed config before the primary checkout's", () => {
    const { home, repo } = makeTempEnv();
    const git = (...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo });
    writeFile(join(repo, ".jjx/config.toml"), '[checks]\ntest = "committed"\n');
    git("add", "-f", ".jjx/config.toml");
    git("commit", "-q", "-m", "i");
    const wt = join(repo, "../wt");
    expect(git("worktree", "add", "-q", wt).exitCode).toBe(0);
    writeFile(join(repo, ".jjx/config.toml"), '[checks]\ntest = "primary edit"\n');
    expect(runConfig(wt, home).stdout).toContain('checks.test = "committed"');
  });

  test("old tracker keys fail with the new name", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(repo, ".jjx/config.toml"), '[trackers]\nhuman = "github"\n');
    const res = runConfig(repo, home);
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain("trackers.human was renamed to trackers.external.type");
  });

  test("tracker types are validated; the internal tracker is markdown only", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(repo, ".jjx/config.toml"), '[trackers.internal]\ntype = "github"\n');
    const internal = runConfig(repo, home);
    expect(internal.exitCode).toBe(1);
    expect(internal.stderr).toContain("aren't supported for the internal tracker yet");

    writeFile(join(repo, ".jjx/config.toml"), '[trackers.external]\ntype = "jira"\n');
    expect(runConfig(repo, home).stderr).toContain("trackers.external.type must be one of markdown | github | linear");

    writeFile(join(repo, ".jjx/config.toml"), '[trackers.external]\ntype = "linear"\nteam = "ENG"\n');
    const ok = runConfig(repo, home);
    expect(ok.exitCode).toBe(0);
    expect(ok.stdout).toContain('trackers.external.type = "linear"');
    expect(ok.stdout).toContain('trackers.internal.dir = ".jjx/tickets"');
  });

  test("rejects invalid arguments with exit 1", () => {
    const { home, repo } = makeTempEnv();
    writeFile(join(home, ".config/jjx/config.toml"), "[roles]\n");
    const res = runConfig(repo, home, ["--level", "9"]);
    expect(res.exitCode).toBe(1);
    expect(res.stderr).toContain("usage:");
  });
});
