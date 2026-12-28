import { spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launch } from "./launch.ts";
import { demonstrate } from "../research/release.ts";
const server = "http://127.0.0.1:4294";
const baseURL = "http://127.0.0.1:4295";
const temp = mkdtempSync(join(tmpdir(), "client-"));
test.use({ baseURL });
// O cpSync do Node 24 aborta no Windows quando o caminho tem acentos.
function copy(target: string) {
  mkdirSync(target);
  for (const name of readdirSync("dist")) copyFileSync(join("dist", name), join(target, name));
}
const running: ChildProcess[] = [];
let pin = "";
const start = async (args: string[], env: Record<string, string>) =>
  running.push(await launch(args, env));
test.beforeAll(async () => {
  copy(join(temp, "dist"));
  pin = demonstrate(join(temp, "dist"), temp);
  await start(["apps/server/main.ts"], {
    DB_PATH: join(temp, "test.sqlite"),
    PORT: "4294",
    SERVE_CLIENT: "0",
  });
  await start(["apps/client/main.ts", temp, pin], {
    CLIENT_DIR: join(temp, "dist"),
    CLIENT_PORT: "4295",
    SERVER: server,
  });
});
test.afterAll(() => {
  for (const child of running) child.kill();
});
const inspect = (origin: string) =>
  spawnSync(process.execPath, ["research/verify-client.mjs", origin, temp, pin], {
    encoding: "utf8",
  });
test("should_run_when_client_is_verified_apart_from_the_data_server", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  expect((await fetch(server)).ok).toBe(false);
  for (const url of [baseURL, server]) {
    const response = await fetch(url);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("permissions-policy")).toContain("camera=(), microphone=()");
  }
  await page.goto("/");
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
  const password = randomBytes(12).toString("hex"),
    phrase = randomBytes(12).toString("hex");
  const enter = async () => {
    await page.fill("#access [name=password]", password);
    await page.fill("#access [name=phrase]", phrase);
    await page.click("#submit");
  };
  await page.click("#begin");
  await enter();
  await page.click("#saved");
  await enter();
  await expect(page.locator("#connection")).toContainText("Conectado");
  expect(problems).toEqual([]);
  expect(inspect(baseURL).status).toBe(0);
  expect(inspect(server).status).toBe(1);
  const foreign = await fetch(`${baseURL}/login`, { method: "POST", body: "{}" });
  expect(foreign.status).toBe(403);
});
test("should_refuse_when_script_is_injected_or_asset_changes", async ({ page }) => {
  await page.goto("/");
  const blocked = await page.evaluate(() => {
    const failed = (run: () => unknown) => {
      try {
        run();
        return false;
      } catch {
        return true;
      }
    };
    return [
      failed(() => {
        document.createElement("div").innerHTML = "<b>x</b>";
      }),
      failed(() => new Worker("/worker.js")),
      failed(() => {
        document.createElement("script").src = "/main.js";
      }),
    ];
  });
  expect(blocked).toEqual([true, true, true]);
  const altered = join(mkdtempSync(join(tmpdir(), "altered-")), "dist");
  copy(altered);
  appendFileSync(join(altered, "main.js"), " ");
  const result = spawnSync(process.execPath, ["apps/client/main.ts", temp, pin], {
    env: { ...process.env, CLIENT_DIR: altered, CLIENT_PORT: "4296" },
    encoding: "utf8",
    timeout: 10000,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Artefato ou lockfile divergente");
});

test("should_refuse_when_standalone_provenance_or_revision_changes", () => {
  const run = (folder: string, revision?: string) =>
    spawnSync(
      process.execPath,
      ["research/verify-client.mjs", baseURL, folder, pin, ...(revision ? [revision] : [])],
      { encoding: "utf8", timeout: 15000 },
    );
  expect(run(temp).status).toBe(0);
  expect(run(temp, "0".repeat(40)).status).toBe(1);
  const altered = mkdtempSync(join(tmpdir(), "provenance-"));
  for (const name of ["public.txt", "signature.txt", "manifest.json", "provenance.json"])
    copyFileSync(join(temp, name), join(altered, name));
  const envelope = JSON.parse(readFileSync(join(altered, "provenance.json"), "utf8"));
  envelope.payload = Buffer.from("{}").toString("base64");
  writeFileSync(join(altered, "provenance.json"), JSON.stringify(envelope));
  const result = run(altered);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("proveniência inválida");
});
test("should_refuse_when_upstream_transport_is_plaintext_outside_loopback", () => {
  const result = spawnSync(process.execPath, ["apps/client/main.ts", temp, pin], {
    env: { ...process.env, SERVER: "http://invalid.example", CLIENT_PORT: "4299" },
    encoding: "utf8",
    timeout: 5000,
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Servidor remoto exige HTTPS");
});
test("should_end_the_request_when_the_data_server_stops_mid_response", async () => {
  // Servidor sintético que promete mais do que envia e corta a conexão.
  const broken = createServer((req, res) => {
    req.resume();
    res.writeHead(200, { "content-length": "1000" });
    res.write("{");
    setTimeout(() => req.socket.destroy(), 50);
  });
  await new Promise<void>((resolve) => broken.listen(4297, "127.0.0.1", resolve));
  await start(["apps/client/main.ts", temp, pin], {
    CLIENT_DIR: join(temp, "dist"),
    CLIENT_PORT: "4298",
    SERVER: "http://127.0.0.1:4297",
  });
  const origin = "http://127.0.0.1:4298";
  const ask = async () => {
    try {
      const answer = await fetch(`${origin}/inbox`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(5000),
      });
      await answer.text();
      return "completa";
    } catch (error) {
      return (error as Error).name;
    }
  };
  // A falha precisa chegar à página, sem espera indefinida e sem derrubar o iniciador.
  expect(await ask()).toBe("TypeError");
  expect(await ask()).toBe("TypeError");
  expect((await fetch(origin)).ok).toBe(true);
  broken.close();
});
