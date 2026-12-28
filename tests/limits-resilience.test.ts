import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { generate } from "../packages/crypto.ts";
import { solve } from "../packages/work.ts";

test("should_preserve_quotas_and_expose_saturation_when_tracking_is_continuously_fed", async (t) => {
  const origin = "http://127.0.0.1:4298";
  const child = spawn(process.execPath, ["tests/limits-fixture.ts"], {
    env: {
      ...process.env,
      PORT: "4298",
      DB_PATH: join(mkdtempSync(join(tmpdir(), "limits-")), "test.sqlite"),
      SERVE_CLIENT: "0",
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  });
  t.after(() => child.kill());
  if (!child.stdout) throw Error("Saída do servidor indisponível.");
  await Promise.race([
    once(child.stdout, "data", { signal: AbortSignal.timeout(10000) }),
    once(child, "exit").then(() => {
      throw Error("Servidor de ensaio indisponível.");
    }),
  ]);
  const post = (route: string, data: unknown, token?: string) =>
    fetch(`${origin}/${route}`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
  const access = `a${randomBytes(12).toString("hex").slice(0, 23)}`;
  const password = randomBytes(24).toString("hex");
  const { device } = await generate(`p${randomBytes(12).toString("hex").slice(0, 23)}`);
  const challenge = (await (await post("challenge", {})).json()).challenge;
  assert.equal(
    (
      await post("register", {
        device,
        access,
        password,
        recovery: randomBytes(32).toString("base64"),
        alias: "",
        work: await solve(challenge),
      })
    ).status,
    200,
  );
  const login = () => post("login", { name: access, password });
  assert.equal((await login()).status, 200);
  async function command(op: string, ms?: number) {
    const response = once(child, "message", { signal: AbortSignal.timeout(10000) });
    child.send({ op, access, ms });
    return (await response)[0].result;
  }
  assert.deepEqual(await command("fill"), { paused: true, admitted: false });
  // Um acesso já registrado no mapa de falhas pode autenticar e libera sua entrada.
  const accepted = await login();
  assert.equal(accepted.status, 200);
  const { token } = await accepted.json();
  assert.equal(await command("refill"), true);
  // Uma credencial correta sem entrada prévia é recusada na saturação.
  assert.equal((await login()).status, 429);
  assert.equal((await post("directory", {}, token)).status, 200);
  for (let i = 0; i < 4; i++)
    assert.deepEqual(await command("feed-buckets"), { admitted: false, quota: false });
  for (let i = 0; i < 2; i++) assert.deepEqual(await command("feed-failures"), { paused: true });
  assert.equal((await login()).status, 429);
  assert.deepEqual(await command("advance", 16 * 60000), { paused: false, admitted: true });
  assert.equal((await login()).status, 200);
  assert.deepEqual(await command("quota"), [false, false, false, false, false, false]);
  await command("advance", 25 * 3600000);
  assert.deepEqual(await command("quota"), [true, true, true, true, true, false]);
});
