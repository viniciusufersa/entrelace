// Reconstrói o commit atual em pasta limpa, com instalação pelos lockfiles, e compara com dist.
// Uso: node research/reproduce.mjs [commit] [--review]
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const [revision = "HEAD", option, extra] = process.argv.slice(2);
if ((option !== undefined && option !== "--review") || extra !== undefined)
  throw Error("Uso: node research/reproduce.mjs [commit] [--review]");
const commit = execFileSync(
  "git",
  ["rev-parse", "--verify", "--end-of-options", `${revision}^{commit}`],
  {
    encoding: "utf8",
  },
).trim();
const folder = mkdtempSync(join(tmpdir(), "entrelace-build-"));
const run = (command) => {
  const r = spawnSync(command, {
    cwd: folder,
    shell: true,
    encoding: "utf8",
    env: { ...process.env, TMPDIR: folder, TMP: folder, TEMP: folder },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error(`${command}\n${r.stdout}${r.stderr}`);
  return r.stdout;
};
try {
  execFileSync("git", [
    "archive",
    "--format=tar",
    `--output=${join(folder, "source.tar")}`,
    commit,
  ]);
  run("tar -xf source.tar");
  run("npm ci --ignore-scripts --prefer-offline --no-audit --no-fund");
  run("npm run lab:install -- --prefer-offline --no-audit --no-fund");
  run("npm run build");
  const sum = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
  const names = readdirSync(join(folder, "dist")).sort();
  const same = JSON.stringify(names) === JSON.stringify(readdirSync("dist").sort());
  if (!names.length || !same) throw Error("Divergência de inventário em dist");
  const hashes = (paths) =>
    Object.fromEntries(paths.map((path) => [path, sum(join(folder, path))]));
  const build = hashes(names.map((name) => `dist/${name}`));
  const different = Object.keys(build).filter((path) => build[path] !== sum(path));
  if (different.length) throw Error(`Divergência: ${different.join(", ")}`);
  if (option === "--review") {
    const inputs = hashes([
      "package-lock.json",
      "apps/lab/mls/package-lock.json",
      "tests/relay-vector.json",
      "tests/mlswg.json",
      "tests/mls-wire.json",
      "research/interop/check.ps1",
      ...readdirSync(join(folder, "research/formal"))
        .sort()
        .filter((name) => /\.(tla|cfg|pv|sh)$/.test(name))
        .map((name) => `research/formal/${name}`),
    ]);
    const suites = [
      "crypto",
      "profile",
      "relay",
      "participant",
      "sessions",
      "relations",
      "consent-chain",
      "transparency",
      "witness",
      "server",
      "limits-resilience",
      "backup",
      "monitor",
    ];
    const tests = suites.map((name) => `tests/${name}.test.ts`);
    const tap = run(`node --test --test-reporter=tap --test-concurrency=1 ${tests.join(" ")}`);
    const totals = Object.fromEntries(
      [...tap.matchAll(/^# (tests|pass|fail|skipped|cancelled|todo) (\d+)$/gm)].map(
        ([, name, value]) => [name, Number(value)],
      ),
    );
    if (!totals.tests || totals.pass !== totals.tests) throw Error("Execução incompleta");
    console.log(
      JSON.stringify(
        {
          commit,
          node: process.version,
          npm: run("npm --version").trim(),
          inputs,
          build,
          tests: hashes(tests),
          totals,
        },
        null,
        2,
      ),
    );
  } else console.log(`REPRODUZIDO · ${names.length} arquivos idênticos · commit ${commit}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
