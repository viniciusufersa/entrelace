// Perfil v3 entre TypeScript (hpke-js e noble) e Java (Bouncy Castle).
// Uso: node research/interop/relation.ts <pasta do bcprov>. O JAR é conferido por check.ps1.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { openFrom, party, sealTo } from "../../packages/relay.ts";
import { generateParty } from "../../packages/relay.ts";
const jar = join(resolve(process.argv[2]), "bcprov-jdk18on-1.87.jar");
const vector = JSON.parse(readFileSync("tests/relay-vector.json", "utf8"));
const me = await generateParty();
const own = await sealTo(me, vector.recipient.party, vector.box, vector.value);
const flat = (p: { kem: string; verify: string; pq: string }) => [p.kem, p.verify, p.pq];
const results = [];
for (const [name, sender, envelope] of [
  ["vetor congelado", vector.sender, vector.envelope],
  ["envelope novo", me.party, own],
] as const) {
  const line = [
    vector.recipient.secret,
    ...flat(vector.recipient.party),
    ...flat(sender),
    vector.box,
    envelope.enc,
    envelope.body,
  ].join(" ");
  const java = spawnSync("java", ["-cp", jar, "research/interop/Relation.java"], {
    input: `${line}\n`,
    encoding: "utf8",
    maxBuffer: 1e6,
  });
  assert.equal(java.status, 0, java.stderr);
  const [text, control, sent] = java.stdout.trim().split(/\r?\n/);
  assert.deepEqual(JSON.parse(Buffer.from(text, "base64").toString("utf8")), vector.value);
  assert.equal(control, "recusado");
  const [kem, verify, pq, enc, body] = sent.split(" ");
  const peer = party.parse({ kem, verify, pq });
  const answer = await openFrom(vector.recipient, vector.box, { v: 3, enc, body }, peer);
  assert.equal(answer.type === "text" && answer.text, "Emitido em Java · ç");
  await assert.rejects(openFrom(vector.recipient, vector.box, { v: 3, enc, body }, vector.sender));
  results.push({ envelope: name, tsToJava: true, wrongBoxRefused: true, javaToTs: true });
}
console.log(JSON.stringify({ profile: "v3", kem: "0x647a", bc: "1.87", results }));
