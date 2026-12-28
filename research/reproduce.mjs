// Reconstrói o commit atual em pasta limpa, com instalação pelos lockfiles, e compara com dist.
// Uso: node research/reproduce.mjs [commit]
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const commit = execFileSync("git", ["rev-parse", process.argv[2] ?? "HEAD"], { encoding: "utf8" }).trim();
const folder = mkdtempSync(join(tmpdir(), "entrelace-build-"));
const run = (command) => {
  const r = spawnSync(command, { cwd: folder, shell: true, encoding: "utf8" });
  if (r.status) throw Error(`${command}\n${r.stdout}${r.stderr}`);
};
try {
  execFileSync("git", ["archive", "--format=tar", `--output=${join(folder, "source.tar")}`, commit]);
  run("tar -xf source.tar");
  run("npm ci --ignore-scripts --prefer-offline --no-audit --no-fund");
  run("npm run lab:install -- --prefer-offline --no-audit --no-fund");
  run("npm run build");
  const sum = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
  const names = readdirSync(join(folder, "dist")).sort();
  const same = JSON.stringify(names) === JSON.stringify(readdirSync("dist").sort());
  const different = names.filter((n) => sum(join(folder, "dist", n)) !== sum(join("dist", n)));
  if (!same || different.length) throw Error(`Divergência: ${different.join(", ") || "inventário"}`);
  console.log(`REPRODUZIDO · ${names.length} arquivos idênticos · commit ${commit}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
