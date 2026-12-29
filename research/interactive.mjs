// Uso: node research/interactive.mjs <arquivo-de-saída-novo>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { adversary } from "../apps/lab/adversary.ts";
import { resultSchema } from "../apps/lab/research-contract.ts";

const [, , output] = process.argv;
if (!output) throw Error("Informe um destino novo.");
const relay = readFileSync("packages/relay.ts", "utf8").replaceAll("\r\n", "\n");
const sha256 = createHash("sha256").update(relay).digest("hex");
const results = [];
for (const persistent of [false, true]) {
  const result = await adversary(persistent);
  result.provenance.sha256 = sha256;
  results.push(resultSchema.parse(result));
}
writeFileSync(output, JSON.stringify({ node: process.version, results }, null, 2), { flag: "wx" });
