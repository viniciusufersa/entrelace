// Uso: node research/formal/example.mjs <tla2tools.jar> <arquivo-de-saída-novo>
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const [jar, output] = process.argv.slice(2);
if (!jar || !output) throw Error("Informe o JAR e o destino novo.");
const tool = resolve(jar);
const expected = "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88";
if (createHash("sha256").update(readFileSync(tool)).digest("hex") !== expected)
  throw Error("Hash do TLC divergente.");
const folder = mkdtempSync(join(tmpdir(), "entrelace-tlc-"));
try {
  for (const file of ["Outbox.tla", "OutboxExample.tla", "OutboxExample.cfg"])
    copyFileSync(join("research/formal", file), join(folder, file));
  const run = spawnSync(
    "java",
    [
      "-cp",
      tool,
      "tlc2.TLC",
      "-workers",
      "1",
      "-seed",
      "42",
      "-config",
      "OutboxExample.cfg",
      "OutboxExample.tla",
    ],
    { cwd: folder, encoding: "utf8" },
  );
  if (run.error) throw run.error;
  const start = run.stdout.indexOf("Error: Invariant NoPublish is violated.");
  const end = run.stdout.slice(start).search(/\d+ states generated/);
  if (run.status !== 12 || start < 0 || end < 0 || !run.stdout.includes("TLC2 Version 2.19"))
    throw Error("O controle negativo não produziu o traço esperado.");
  writeFileSync(output, run.stdout.slice(start, start + end).replace(/\r+\n/g, "\n"), {
    flag: "wx",
  });
} finally {
  rmSync(folder, { recursive: true, force: true });
}
