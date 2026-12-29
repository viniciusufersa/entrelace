import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generate } from "../packages/crypto.ts";
import { solve } from "../packages/work.ts";
import { launch } from "./launch.ts";
import { checkBackup } from "../apps/server/check-backup.ts";
import { DatabaseSync } from "node:sqlite";
test("should_restore_service_when_copy_was_taken_during_use", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "backup-"));
  const path = join(folder, "test.sqlite");
  const copy = join(folder, "copia");
  const client = (port: string) => {
    const origin = `http://127.0.0.1:${port}`;
    return async (route: string, input: unknown, key = "") => {
      const headers = {
        Origin: origin,
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      };
      const init = { method: "POST", headers, body: JSON.stringify(input) };
      const response = await fetch(`${origin}/${route}`, init);
      return { status: response.status, body: await response.json() };
    };
  };
  const serve = async (file: string, port: string) => {
    const child = await launch(["apps/server/main.ts"], { DB_PATH: file, PORT: port });
    t.after(() => child.kill());
    return client(port);
  };
  const password = randomBytes(16).toString("hex");
  async function register(post: ReturnType<typeof client>) {
    const access = `a${randomBytes(12).toString("hex").slice(1)}`;
    const { device } = await generate(`p${randomBytes(12).toString("hex").slice(1)}`);
    const { challenge } = (await post("challenge", {})).body;
    const recovery = randomBytes(32).toString("base64");
    const work = await solve(challenge);
    const body = { device, password, access, alias: "", recovery, work };
    assert.equal((await post("register", body)).status, 200);
    return { access, key: (await post("login", { name: access, password })).body.token };
  }
  const reserve = { alias: "", username: "estrela", visible: true };
  const first = await serve(path, "4296");
  const owner = await register(first);
  assert.equal((await first("preferences", reserve, owner.key)).status, 200);
  const run = (target: string) =>
    spawnSync(process.execPath, ["apps/server/backup.ts", target], {
      env: { ...process.env, DB_PATH: path },
      encoding: "utf8",
    });
  const result = run(copy);
  assert.equal(result.status, 0, result.stderr);
  const file = join(copy, "entrelace.sqlite");
  const verify = (reference: string) =>
    spawnSync(process.execPath, ["apps/server/check-backup.ts", copy, reference], {
      encoding: "utf8",
    });
  assert.equal(verify(path).status, 0);
  assert.equal(verify(file).status, 1);
  const altered = new DatabaseSync(file);
  try {
    altered.exec("INSERT INTO erased VALUES('synthetic-marker')");
    assert.throws(() => checkBackup(file, path), /divergente/);
    altered.exec("DELETE FROM erased WHERE name='synthetic-marker'");
  } finally {
    altered.close();
  }
  assert.equal(verify(path).status, 0);
  assert.notEqual(run(copy).status, 0);
  const late = await register(first);
  assert.equal(verify(path).status, 1);
  const start = performance.now();
  const second = await serve(join(copy, "entrelace.sqlite"), "4297");
  assert.equal((await second("login", { name: owner.access, password })).status, 200);
  t.diagnostic(
    `Abertura da cópia até login sintético: ${Math.round(performance.now() - start)} ms`,
  );
  assert.equal((await second("login", { name: late.access, password })).status, 401);
  // A chave de reservas acompanha a cópia. O nome continua reservado.
  const other = await register(second);
  assert.equal((await second("preferences", reserve, other.key)).status, 409);
  // Sem a chave correta o servidor não inicia.
  writeFileSync(join(copy, "entrelace.sqlite.pepper"), randomBytes(32));
  const broken = { DB_PATH: join(copy, "entrelace.sqlite"), PORT: "4298" };
  await assert.rejects(launch(["apps/server/main.ts"], broken), /pepper/);
  assert.throws(() => checkBackup(file), /reservas/);
  const before = join(folder, "antes");
  assert.equal(run(before).status, 0);
  const previous = join(before, "entrelace.sqlite");
  checkBackup(previous, path);
  assert.equal((await first("revoke", { password }, late.key)).status, 200);
  assert.throws(() => checkBackup(previous, path), /divergente/);
  const after = join(folder, "depois");
  assert.equal(run(after).status, 0);
  const current = join(after, "entrelace.sqlite");
  checkBackup(current, path);
  assert.equal((await first("erase", { password }, owner.key)).status, 200);
  assert.throws(() => checkBackup(current, path), /divergente/);
  const witness = new DatabaseSync(`${current}.witness.sqlite`);
  witness.exec("INSERT INTO head VALUES('ana','bia','sid','invalido')");
  witness.close();
  assert.throws(() => checkBackup(current), /Testemunha/);
  const missing = join(folder, "incompleto");
  copyFileSync(current, missing);
  copyFileSync(`${current}.witness.sqlite`, `${missing}.witness.sqlite`);
  const failed = spawnSync(process.execPath, ["apps/server/backup.ts", join(folder, "recusada")], {
    env: { ...process.env, DB_PATH: missing },
    encoding: "utf8",
  });
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /incompleto/);
});
