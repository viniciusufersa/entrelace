import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
// Componentes e desenhos não podem alcançar chaves, cofre, rede ou armazenamento.
for (const folder of ["ui", "drawing"])
  test(`should_stay_presentational_when_${folder}_is_loaded`, () => {
    const root = new URL(`../apps/web/${folder}/`, import.meta.url);
    const files = readdirSync(root).filter((x) => x.endsWith(".ts"));
    assert.ok(files.length);
    for (const file of files) {
      const code = readFileSync(new URL(file, root), "utf8");
      for (const [, path] of code.matchAll(/from "([^"]+)"/g))
        assert.match(path, /^(\.|\.\.\/(ui|drawing))\/[a-z]+\.ts$/, `${file} importa ${path}`);
      assert.doesNotMatch(code, /\b(fetch|WebSocket|localStorage|indexedDB|crypto)\s*[.(]/, file);
      assert.doesNotMatch(code, /innerHTML|insertAdjacentHTML|setAttribute\("style"/, file);
    }
  });
