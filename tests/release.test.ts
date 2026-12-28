import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  appendFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { check, demonstrate } from "../research/release.ts";
test("should_refuse_when_release_key_signature_or_asset_changes", () => {
  const temp = mkdtempSync(join(tmpdir(), "release-"));
  const folder = join(temp, "dist");
  mkdirSync(folder);
  for (const name of readdirSync("dist"))
    writeFileSync(join(folder, name), readFileSync(join("dist", name)));
  const pin = demonstrate(folder, temp);
  const source = check(folder, temp, pin);
  assert.match(source.digest.gitCommit, /^[a-f0-9]{40}$/);
  assert.throws(() => check(folder, temp, pin, "0".repeat(40)), /Revisão/);
  if (!source.annotations.modified)
    assert.deepEqual(check(folder, temp, pin, source.digest.gitCommit), source);
  const file = join(temp, "provenance.json");
  const original = readFileSync(file, "utf8");
  const envelope = JSON.parse(original);
  const body = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
  body.predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit = "0".repeat(40);
  envelope.payload = Buffer.from(JSON.stringify(body)).toString("base64");
  writeFileSync(file, JSON.stringify(envelope));
  assert.throws(() => check(folder, temp, pin), /Proveniência/);
  writeFileSync(file, original);
  assert.throws(() => check(folder, temp, "0".repeat(64)), /divergente/);
  appendFileSync(join(folder, "main.js"), " ");
  assert.throws(() => check(folder, temp, pin), /Artefato/);
  writeFileSync(join(temp, "signature.txt"), Buffer.alloc(64).toString("base64"));
  assert.throws(() => check(folder, temp, pin), /Assinatura/);
});
