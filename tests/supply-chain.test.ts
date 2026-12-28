import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inspectLock } from "../research/supply-chain.ts";

test("should_require_registry_and_integrity_when_inspecting_both_locks", () => {
  for (const file of ["package-lock.json", "apps/lab/mls/package-lock.json"]) {
    const lock = JSON.parse(readFileSync(file, "utf8"));
    assert(inspectLock(lock) > 0);
    const path = Object.keys(lock.packages).find(Boolean);
    assert(path);
    const changed = structuredClone(lock);
    changed.packages[path].resolved = "https://example.invalid/package.tgz";
    assert.throws(() => inspectLock(changed));
    changed.packages[path] = { ...lock.packages[path], integrity: "sha512-invalid" };
    assert.throws(() => inspectLock(changed));
    changed.packages[path] = { ...lock.packages[path], link: true };
    assert.throws(() => inspectLock(changed));
  }
});
