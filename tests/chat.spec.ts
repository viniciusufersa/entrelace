import { version } from "../packages/version.ts";
import { test, expect, type Page } from "@playwright/test";
import { inspect } from "./inspect.ts";
import { randomBytes } from "node:crypto";
const password = randomBytes(16).toString("hex"),
  phrase = randomBytes(16).toString("hex");
const accesses = new Map<string, string>();
async function credentials(p: Page, name: string) {
  if (await p.locator("#accessId").isEditable())
    await p.fill("[name=name]", accesses.get(name) ?? name);
  else accesses.set(name, await p.inputValue("#accessId"));
  await p.fill("#access [name=password]", password);
  await p.fill("[name=phrase]", phrase);
  await p.click("#submit");
}
async function register(p: Page, name: string) {
  await p.goto("/");
  await p.click("#begin");
  await expect(p.locator("#accessId")).toHaveAttribute("autocomplete", "username");
  await expect(p.locator("#access [name=password]")).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  await credentials(p, name);
  await p.waitForSelector("#backupCode:visible");
  const recovery = await p.innerText("#backupCode");
  expect(await p.innerText("#accessCode")).toBe(accesses.get(name));
  await p.click("#saved");
  await expect(p.locator("#access [name=password]")).toHaveAttribute(
    "autocomplete",
    "current-password",
  );
  await credentials(p, name);
  await expect(p.locator("#connection")).toContainText("Conectado");
  return recovery;
}
// A tela de nova conversa abre sozinha só quando não há conversa aberta em tela larga.
async function compose(p: Page) {
  if (!(await p.locator("#search").isVisible())) await p.click("#add");
}
async function control(p: Page, id: string) {
  const panel = p.locator("#session");
  if ((await panel.getAttribute("open")) === null) await panel.locator("summary").click();
  await p.click(id);
  if (["#activate", "#finish", "#legacy"].includes(id)) await p.click("#askYes");
}
async function requestConversation(a: Page, b: Page, input: string, capture?: string) {
  await compose(a);
  await a.fill("[name=peer]", input);
  await a.click("#search button");
  await expect(a.locator("#requests")).toContainText("Aguardando aceite");
  await b.click("#requests [data-status=incoming]");
  await expect(b.locator("#verify")).toBeVisible();
  if (capture) await b.screenshot({ path: capture, animations: "disabled" });
  const alice = await b.innerText("#theirs"),
    bruno = await b.innerText("#own");
  await b.click("#trust");
  await a.click("#requests [data-status=accepted]");
  await expect(a.locator("#verify")).toBeVisible();
  expect(await a.innerText("#own")).toBe(alice);
  expect(await a.innerText("#theirs")).toBe(bruno);
}
async function send(p: Page, text: string) {
  await p.fill("[name=text]", text);
  await p.click("#composer button");
}
test("should_exchange_when_verified_online_and_after_relogin", async ({
  browser,
  baseURL,
}, info) => {
  const a = await browser.newPage({ baseURL, viewport: { width: 1360, height: 850 } });
  const b = await browser.newPage({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const text = "<b>Olá, mensagem sintética</b>";
  const bodies: string[] = [];
  for (const p of [a, b]) {
    p.on("request", (r) => bodies.push(r.postData() ?? ""));
    p.on("pageerror", (e) => console.error(e.name));
  }
  await a.goto("/");
  await a.screenshot({ animations: "disabled", path: info.outputPath("home.png") });
  await register(a, "alice");
  const recovery = await register(b, "bruno");
  await b.click("#configure");
  await b.fill("#publicUsername", "bruno");
  await b.fill("#publicAlias", "Horizonte");
  await b.check("#discover");
  await b.click("#preferences button");
  await expect(b.locator("#notice")).toContainText("Perfil salvo");
  await b.screenshot({
    path: info.outputPath("privacy.png"),
    animations: "disabled",
    fullPage: true,
  });
  await b.click("#returnChat");
  await requestConversation(a, b, "@bruno", info.outputPath("consent.png"));
  expect(await a.textContent("#contactRoot")).toEqual(await b.textContent("#myRoot"));
  await a.click("#verify details summary");
  await a.screenshot({ path: info.outputPath("identity.png"), animations: "disabled" });
  await a.click("#trust");
  const start = Date.now();
  await send(a, text);
  await expect(b.locator("#messages")).toContainText(text);
  console.log("Entrega sintética pela interface (ms)", Date.now() - start);
  await expect(a.locator("#messages")).toContainText("Entregue");
  await expect(b.locator("#messages b")).toHaveCount(0);
  await send(b, "Recebi por aqui.");
  await expect(a.locator("#messages")).toContainText("Recebi por aqui.");
  await expect(a.locator("#contacts")).toContainText("Recebi por aqui.");
  await a.locator("#messages button").last().focus();
  await a.keyboard.press("Enter");
  await expect(a.locator("#proof")).toContainText("Assinatura e tag autenticada verificadas");
  await expect(a.locator("#proof")).toContainText("X-Wing");
  await expect(a.locator("#proof")).toContainText(/\d+ B · encapsulamento 1120 B/);
  await a.locator("#proof").getByRole("tab", { name: "Estrutura" }).click();
  await a.locator("#proof summary").click();
  await expect(a.locator("#proof meter")).toHaveCount(6);
  await expect(a.locator("#proof")).toContainText("Tag AES-GCM · 16 B");
  await expect(a.locator("#proof")).toContainText(`Aplicação ${version}`);
  await expect(a.locator("#proof")).toContainText("Inclusão verificada");
  await a.screenshot({ animations: "disabled", path: info.outputPath("inspector.png") });
  await a.keyboard.press("Escape");
  await a.locator("#messages button").first().click();
  await expect(a.locator("#proof")).toContainText("Abertura remota não comprovada");
  await a.click("#dismiss");
  await b.screenshot({ animations: "disabled", path: info.outputPath("mobile.png") });
  await b.click("#theme");
  await b.locator("#messages button").first().click();
  await expect(b.locator("#proof")).toContainText("Assinatura e tag");
  await b.screenshot({ animations: "disabled", path: info.outputPath("mobile-dark.png") });
  await b.keyboard.press("Escape");
  await a.screenshot({ animations: "disabled", path: info.outputPath("chat.png") });
  expect(await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await a.setViewportSize({ width: 820, height: 980 });
  await a.click("#theme");
  await a.screenshot({ animations: "disabled", path: info.outputPath("tablet-chat.png") });
  await a.setViewportSize({ width: 1360, height: 850 });
  await b.click("#login");
  await b.click("#leave");
  await b.waitForSelector("#begin");
  await send(a, "Entrega diferida");
  await expect(a.locator("#messages")).toContainText("Enviada");
  await b.click("#login");
  await credentials(b, "bruno");
  await expect(b.locator("#contacts strong")).toHaveText("1");
  await b.click("#contacts button");
  await expect(b.locator("#messages")).toContainText("Entrega diferida");
  await expect(b.locator("#messages p")).toHaveCount(3);
  for (const body of bodies) {
    expect(body.includes(text) || body.includes(phrase) || /"(secret|sign|text)":/.test(body)).toBe(
      false,
    );
  }
  const replacement = await browser.newPage({ baseURL });
  await replacement.goto("/");
  await replacement.click("#login");
  await replacement.click("#reset");
  await replacement.fill("[name=code]", recovery);
  await credentials(replacement, "bruno");
  await expect(replacement.locator("#saved")).toBeVisible();
  await expect(b.locator("#begin")).toBeVisible();
  await send(a, "Não deve ser enviada");
  await expect(a.locator("#warning")).toContainText("identidade mudou");
  await expect(a.locator("#warning")).toContainText("chave de recuperação deste contato assinou");
  await expect(a.locator("#messages")).not.toContainText("Não deve ser enviada");
  await a.click("#close");
  await a.route("**/send", (route) => route.abort());
  await expect(a.locator("#composer textarea")).toHaveValue("Não deve ser enviada");
  expect(await replacement.innerText("#accessCode")).not.toBe(accesses.get("bruno"));
  expect(await replacement.innerText("#backupCode")).not.toBe(recovery);
  await replacement.close();
  await a.close();
  await b.close();
});
test("should_export_when_lab_finishes", async ({ page }, info) => {
  await page.goto("/");
  await page.click("nav [data-page=lab]");
  await page.click("#run");
  await expect(page.locator("#bars svg")).toHaveCount(3, { timeout: 30000 });
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("lab.png"),
    fullPage: true,
  });
  await page.selectOption("#metric", "encapMs");
  await expect(page.locator("#statistics tr")).toHaveCount(4);
  await page.click("#theme");
  await page.setViewportSize({ width: 820, height: 1060 });
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("lab-tablet.png"),
    fullPage: true,
  });
  for (const ext of ["csv", "json"]) {
    const file = page.waitForEvent("download");
    await page.click(`#${ext}`);
    const saved = await file;
    expect(saved.suggestedFilename()).toBe(`entrelace.${ext}`);
    await saved.saveAs(info.outputPath(`browser.${ext}`));
  }
});

import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
let child: ChildProcess;
const serverPort = (index: number) => String(4390 + index);
test.use({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright exige desestruturação das fixtures
  baseURL: async ({}, use, info) => use(`http://127.0.0.1:${serverPort(info.parallelIndex)}`),
});
// biome-ignore lint/correctness/noEmptyPattern: Playwright exige desestruturação das fixtures
test.beforeAll(async ({}, info) => {
  const server = spawn(process.execPath, ["apps/server/main.ts"], {
    env: { ...process.env, DB_PATH: ":memory:", PORT: serverPort(info.parallelIndex) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  child = server;
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Servidor indisponível");
    }),
  ]);
});
test.afterAll(async () => {
  if (child?.exitCode === null && !child.signalCode) {
    const done = once(child, "exit");
    child.kill();
    await done;
  }
});
test("should_isolate_when_browsing_lab_history_and_stopping", async ({ page }, info) => {
  const sends: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") sends.push(r.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.click("nav [data-page=lab]");
  await page.fill("#count", "150");
  await page.click("#run");
  await page.click("#stop");
  await expect(page.locator("#progress")).toContainText("interrompida");
  for (const size of [32, 32, 256]) {
    await page.fill("#size", String(size));
    await page.fill("#count", "5");
    await page.fill("#warmup", "0");
    await page.click("#run");
    await expect(page.locator("#results")).toBeVisible();
    await expect(page.locator("#progress")).toContainText(`${size} B`);
  }
  await expect(page.locator("body")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("lab-mobile.png"),
    fullPage: true,
  });
  await page.reload();
  await page.click("nav [data-page=lab]");
  await page.click("[data-mode=archive]");
  await expect(page.locator("#runs article")).toHaveCount(3);
  await expect(page.locator("#runs .trend")).toHaveCount(1);
  await page.getByText("Excluir", { exact: true }).first().click();
  await page.click("#askYes");
  await expect(page.locator("#runs article")).toHaveCount(2);
  await page.getByText("Abrir resultados").first().click();
  await expect(page.locator("#progress")).toContainText("32 B");
  await page.click("[data-mode=explore]");
  await page.click("#trace");
  await expect(page.locator("#steps button")).toHaveCount(7);
  await page.locator("#steps button").nth(5).click();
  await expect(page.locator("#detail")).toContainText("Encontro às 15h");
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("explore.png"),
    fullPage: true,
  });
  await page.click("[data-mode=simulate]");
  await page.click("#simulateRun");
  await expect(page.locator("#outcomes article")).toHaveCount(4);
  await expect(page.locator("#outcomes")).not.toContainText("inesperado");
  await page.setViewportSize({ width: 1280, height: 940 });
  await page.screenshot({
    path: info.outputPath("simulator.png"),
    animations: "disabled",
    fullPage: true,
  });
  expect(sends).toEqual([]);
});
test("should_rollback_when_local_storage_transaction_aborts", async ({ page }) => {
  await register(page, "clara");
  await page.click("#login");
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key);
      this.transaction.abort();
      IDBObjectStore.prototype.put = put;
      return request;
    };
  });
  await page.click("#history");
  await page.click("#askYes");
  await expect(page.locator("#notice")).toContainText("gravar o cofre");
  await expect(page.locator("#history")).toBeChecked();
});
test("should_compare_when_running_synthetic_mls_without_account", async ({ page }, info) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await page.goto("/");
  await page.click("nav [data-page=lab]");
  await page.selectOption("#study", "sessions");
  await page.fill("#length", "6");
  await page.click("#run");
  await expect(page.locator("#progress")).not.toContainText("Falha");
  await expect(page.locator("#sessionResults")).toBeVisible({ timeout: 20000 });
  await expect(page.locator("#volume tr")).toHaveCount(4);
  await expect(page.locator("#traffic .scale")).toBeVisible();
  await page.getByText("Comparar com o mensageiro persistente", { exact: true }).click();
  await page.locator("#sessionResults details").last().locator("summary").click();
  await expect(page.locator("#signatures")).toContainText("3.309");
  await page.screenshot({
    path: info.outputPath("sessions.png"),
    animations: "disabled",
    fullPage: true,
  });
  const exported = page.waitForEvent("download");
  await page.click("#sessionJson");
  await (await exported).saveAs(info.outputPath("mls-browser.json"));
  await page.reload();
  await page.click("nav [data-page=lab]");
  await page.click("[data-mode=archive]");
  await page.getByText("Comparar perfis").click();
  await expect(page.locator("#sessionDescription")).toContainText("6 mensagens");
  await page.click("[data-mode=explore]");
  await page.click("#sessionTrace");
  await expect(page.locator("#detail")).toContainText("MLS 1.0");
  await page.locator("#steps button").nth(5).click();
  await expect(page.locator("#detail")).toContainText("avançou para 2");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#theme");
  await page.screenshot({
    path: info.outputPath("session-explorer.png"),
    animations: "disabled",
    fullPage: true,
  });
  await page.click("[data-mode=simulate]");
  await page.click("#sessionCheck");
  await expect(page.locator("#sessionChecks")).toContainText("Repetição recusada");
  await page.locator("#simulate details summary").click();
  await page.screenshot({
    path: info.outputPath("continuity.png"),
    animations: "disabled",
    fullPage: true,
  });
  expect(posts).toEqual([]);
});
async function resume(p: Page, name: string) {
  await p.goto("/");
  await p.click("#login");
  await credentials(p, name);
  await expect(p.locator("#connection")).toContainText("Conectado");
  await p.click("#contacts button");
}
async function setupMls(a: Page, b: Page) {
  await register(a, "nara");
  await register(b, "rui");
  await compose(b);
  await b.click("#invitations summary");
  await b.click("#issue");
  await expect(b.locator("#inviteCode")).toHaveText(/^[\w-]{43}$/);
  const invite = await b.innerText("#inviteCode");
  await b.click("#invitations summary");
  await expect(b.locator("#inviteCode")).toBeEmpty();
  await requestConversation(a, b, invite);
  await a.click("#trust");
  const start = Date.now();
  await control(a, "#activate");
  await expect(b.locator("#activate")).toHaveText("Aceitar MLS");
  await control(b, "#activate");
  for (const p of [a, b]) await expect(p.locator("#sessionLabel")).toContainText("época 1");
  return Date.now() - start;
}
test("should_resume_when_mls_delivery_is_offline_or_confirmation_is_lost", async ({
  browser,
  baseURL,
}, info) => {
  const a = await browser.newPage({ baseURL, viewport: { width: 1320, height: 840 } });
  const b = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  let published = "";
  // Duas sessões completas, reinício, restauração e falha de armazenamento.
  test.setTimeout(150000);
  const frames: { kind: string; bytes: number; seq: number }[] = [];
  const times: number[] = [];
  for (const p of [a, b])
    p.on("request", (request) => {
      if (request.url().endsWith("/channel")) {
        const op = request.postDataJSON();
        expect(JSON.stringify(op)).not.toMatch(
          /signaturePrivateKey|secretTree|initPrivateKey|conteúdo sintético/,
        );
        if (op.op === "publish" && op.frame.seq === 8) {
          if (published) expect(JSON.stringify(op.frame) === published).toBe(true);
          published = JSON.stringify(op.frame);
        }
        if (op.op === "publish")
          frames.push({
            kind: op.frame.kind,
            seq: op.frame.seq,
            bytes: Buffer.byteLength(JSON.stringify(op.frame)),
          });
      }
    });
  const setupMs = await setupMls(a, b);
  for (const p of [a, b])
    await p.evaluate(() => {
      const measure: number[] = [];
      (window as Window & { latencies?: number[] }).latencies = measure;
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const start = performance.now();
        const result = original.call(this, value, key);
        this.transaction.addEventListener("complete", () =>
          measure.push(performance.now() - start),
        );
        return result;
      };
    });
  let renewMs = 0;
  for (let i = 0; i < 4; i++) {
    const [from, to] = i % 2 ? [b, a] : [a, b];
    if (i === 2) {
      const start = Date.now();
      await control(b, "#renew");
      await expect(a.locator("#sessionLabel")).toContainText("época 2");
      renewMs = Date.now() - start;
    }
    const text = `Mensagem de teste ${i}`.padEnd(64, ".");
    const start = Date.now();
    await send(from, text);
    await expect(to.locator("#messages")).toContainText(text);
    times.push(Date.now() - start);
    await expect(from.locator("#messages p").last()).toContainText("Entregue");
  }
  const { writeFile } = await import("node:fs/promises");
  const writesMs = await Promise.all(
    [a, b].map((p) => p.evaluate(() => (window as Window & { latencies?: number[] }).latencies)),
  );
  const report = {
    app: version,
    browser: browser.version(),
    frames: [...frames],
    times,
    renewMs,
    setupMs,
    writesMs,
  };
  await a.screenshot({ path: info.outputPath("mls-chat.png"), animations: "disabled" });
  await b.locator("#messages button").first().click();
  await expect(b.locator("#proof")).toContainText("geração 0");
  await expect(b.locator("#proof")).toContainText("Esta mensagem usa 0xf00d");
  await b.screenshot({ path: info.outputPath("mls-proof.png"), animations: "disabled" });
  await b.keyboard.press("Escape");
  await b.goto("about:blank");
  await a.evaluate(() => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      if (input === "/channel" && JSON.parse(String(init?.body)).op === "publish") {
        window.fetch = real;
        throw Error("resposta perdida");
      }
      return response;
    };
  });
  await send(a, "conteúdo sintético offline");
  await expect(a.locator("#sendError")).toContainText("persistida");
  const restart = Date.now();
  await resume(a, "nara");
  await expect(a.locator("#messages p").last()).toContainText("Enviada");
  const recoveryMs = Date.now() - restart;
  await writeFile(
    info.outputPath("exchange.json"),
    JSON.stringify({ ...report, recoveryMs }, null, 2),
  );
  const retried = frames.filter((x) => x.seq === 8);
  expect(retried).toHaveLength(2);
  expect(retried[0]).toEqual(retried[1]);
  await resume(b, "rui");
  await expect(
    b.locator("#messages p").filter({ hasText: "conteúdo sintético offline" }),
  ).toHaveCount(1);
  await expect(a.locator("#messages p").last()).toContainText("Entregue");
  const storedAccess = accesses.get("rui");
  if (!storedAccess) throw Error("Acesso de teste ausente.");
  await b.evaluate(
    (access) =>
      new Promise<void>((resolve, reject) => {
        const db = indexedDB.open("entrelace");
        db.onsuccess = () => {
          const read = db.result.transaction("devices").objectStore("devices").get(access);
          read.onsuccess = () => {
            (window as Window & { backup?: unknown }).backup = read.result;
            db.result.close();
            resolve();
          };
          read.onerror = () => reject(read.error);
        };
      }),
    storedAccess,
  );
  await send(b, "mensagem posterior");
  await expect(a.locator("#messages")).toContainText("mensagem posterior");
  await expect(b.locator("#messages p").last()).toContainText("Entregue");
  await b.evaluate(
    (access) =>
      new Promise<void>((resolve, reject) => {
        const db = indexedDB.open("entrelace");
        db.onsuccess = () => {
          const tx = db.result.transaction("devices", "readwrite");
          tx.objectStore("devices").put((window as Window & { backup?: unknown }).backup, access);
          tx.oncomplete = () => {
            db.result.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    storedAccess,
  );
  await resume(b, "rui");
  await expect(b.locator("#sessionLabel")).toContainText("bloqueado");
  await expect(b.locator("[name=text]")).toBeDisabled();
  await b.screenshot({ path: info.outputPath("blocked.png"), animations: "disabled" });
  await control(b, "#finish");
  await expect(a.locator("#sessionLabel")).toContainText("encerrado");
  await expect(a.locator("[name=text]")).toBeDisabled();
  await control(a, "#legacy");
  await expect(a.locator("#sessionLabel")).toContainText("legado");
  await control(a, "#activate");
  await expect(b.locator("#activate")).toHaveText("Aceitar MLS");
  await control(b, "#activate");
  await expect(a.locator("#sessionLabel")).toContainText("época 1");
  await a.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const result = put.call(this, value, key);
      this.transaction.abort();
      IDBObjectStore.prototype.put = put;
      return result;
    };
  });
  const count = frames.length;
  await send(a, "falha antes da gravação");
  await expect(a.locator("#sendError")).toContainText("interrompida");
  await control(a, "#refresh");
  await expect(a.locator("#sessionLabel")).toContainText("bloqueado");
  expect(frames.length).toBe(count);
  await expect(b.locator("#messages")).not.toContainText("falha antes da gravação");
  await a.close();
  await b.close();
});
test("should_allow_one_writer_when_two_tabs_commit_the_same_revision", async ({ context }) => {
  const { build } = await import("esbuild");
  const result = await build({
    bundle: true,
    write: false,
    format: "esm",
    external: ["node:crypto"],
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import {vault} from "./packages/vault.ts"
 import {generate} from "./packages/crypto.ts"
 let box
 window.initialize=async(phrase,create)=>{
 box=await vault("testeabas",phrase,create?await generate("testeabas"):undefined)
 if(create)await box.save()
 }
 window.commitTab=async()=>{try{await box.save();return "ok"}catch(e){return e.message}}
 `,
    },
  });
  await context.route("**/tabs.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: result.outputFiles[0].text }),
  );
  const tabs = await Promise.all([context.newPage(), context.newPage()]);
  type Harness = Window & {
    initialize: (p: string, f: boolean) => Promise<void>;
    commitTab: () => Promise<string>;
  };
  for (const [i, p] of tabs.entries()) {
    await p.goto("/");
    await p.evaluate((url) => import(url), "/tabs.js");
    await p.evaluate(([key, fresh]) => (window as unknown as Harness).initialize(key, fresh), [
      phrase,
      i === 0,
    ] as const);
  }
  const results = await Promise.all(
    tabs.map((p) => p.evaluate(() => (window as unknown as Harness).commitTab())),
  );
  expect(results.sort()).toEqual(["Cofre alterado em outra aba. Entre novamente.", "ok"]);
});
test("should_compare_when_two_log_views_disagree", async ({ page }, info) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await page.goto("/");
  await page.click("nav [data-page=lab]");
  await page.click("#proofBench summary");
  await page.click("#runRecords");
  await expect(page.locator("#recordTable tr")).toHaveCount(4);
  const download = page.waitForEvent("download");
  await page.click("#recordDownload");
  await (await download).saveAs(info.outputPath("proofs.json"));
  await page.screenshot({
    path: info.outputPath("proofs.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.click("[data-mode=explore]");
  await page.click("#recordTrace");
  await page.locator("#steps button").last().click();
  await expect(page.locator("#detail")).toContainText("Raízes diferentes");
  await page.screenshot({
    path: info.outputPath("fork.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.click("[data-mode=simulate]");
  await page.click("#recordCheck");
  await expect(page.locator("#recordOutcome")).toContainText("Raízes divergentesDetectada");
  await expect(page.locator("#recordOutcome")).not.toContainText("Inesperado");
  await page.reload();
  await page.click("nav [data-page=lab]");
  await page.click("[data-mode=archive]");
  await page.locator("#recordHistory button").first().click();
  await expect(page.locator("#recordTable tr")).toHaveCount(4);
  expect(posts).toEqual([]);
});
test("should_refuse_when_script_fails_integrity", async ({ page }) => {
  await page.route("**/main.js", (r) =>
    r.fulfill({ contentType: "text/javascript", body: "document.title='alterado'" }),
  );
  await page.goto("/");
  await expect(page.locator("script[src='/main.js']")).toHaveAttribute("integrity", /^sha384-/);
  expect(await page.title()).not.toBe("alterado");
});

test("should_distinguish_control_when_examining_interoperability", async ({ page }, info) => {
  await page.goto("/");
  await page.click("nav [data-page=lab]");
  await page.selectOption("#study", "sessions");
  const panel = page.locator("#interop");
  await panel.locator("summary").click();
  await expect(panel).toContainText("Bouncy Castle 1.87");
  await expect(panel).toContainText("0xf00d nem 0xf017");
  await expect(panel).toContainText("somente contra cópia passiva");
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("interop.png"), animations: "disabled" });
});
test("should_keep_credentials_private_when_invited_accounts_block_contact", async ({
  browser,
  baseURL,
}, info) => {
  const a = await browser.newPage({ baseURL, viewport: { width: 1280, height: 850 } });
  const b = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await a.goto("/");
    await a.click("#begin");
    await a.screenshot({
      path: info.outputPath("signup.png"),
      mask: [a.locator("#accessId")],
      maskColor: "#dfe2ed",
      animations: "disabled",
      fullPage: true,
    });
    await register(a, "sol");
    await register(b, "lua");
    await b.click("#configure");
    await expect(b.locator("#discover")).not.toBeChecked();
    await expect(b.locator("#publicUsername")).toHaveValue("");
    await b.fill("#publicAlias", "Nuvem");
    await b.click("#preferences button");
    await expect(b.locator("#notice")).toContainText("Perfil salvo");
    await b.click("#returnChat");
    await compose(b);
    await b.click("#invitations summary");
    await b.screenshot({
      path: info.outputPath("invitation.png"),
      animations: "disabled",
      fullPage: true,
    });
    await b.click("#issue");
    await expect(b.locator("#inviteCode")).toBeVisible();
    const revoked = await b.innerText("#inviteCode");
    await b.click("#cancelInvite");
    await expect(b.locator("#inviteCode")).toBeEmpty();
    await a.fill("[name=peer]", revoked);
    await a.click("#search button");
    await expect(a.locator("#notice")).toContainText("indisponível");
    await b.click("#issue");
    await expect(b.locator("#inviteCode")).toBeVisible();
    const invite = await b.innerText("#inviteCode");
    await b.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            if (text !== document.querySelector("#inviteCode")?.textContent)
              throw Error("Cópia divergente");
          },
        },
      });
    });
    await b.click("#copyInvite");
    await expect(b.locator("#notice")).toContainText("Convite copiado");
    await requestConversation(a, b, invite);
    await expect(b.locator("#inviteCode")).toBeEmpty();
    await expect(a.locator("#who")).toHaveText("Nuvem");
    await a.click("#trust");
    await send(a, "Teste de consentimento");
    await expect(b.locator("#messages")).toContainText("Teste de consentimento");
    for (const p of [a, b]) {
      const body = await p.innerText("body");
      expect(body.includes(invite)).toBe(false);
      for (const access of accesses.values()) expect(body.includes(access)).toBe(false);
    }
    await b.click("#info");
    await b.click("#block");
    await b.keyboard.press("Escape");
    await expect(b.locator("#ask")).toBeHidden();
    await expect(a.locator("[name=text]")).toBeEnabled();
    await b.click("#block");
    await b.click("#askYes");
    for (const p of [a, b]) {
      await expect(p.locator("[name=text]")).toBeDisabled();
      await expect(p.locator("#messages")).toContainText("Teste de consentimento");
    }
  } finally {
    await a.close();
    await b.close();
  }
});
test("should_control_account_when_password_changes_and_account_is_erased", async ({
  browser,
  baseURL,
}, info) => {
  const a = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  const b = await browser.newPage({ baseURL, viewport: { width: 375, height: 812 } });
  const errors: string[] = [];
  for (const p of [a, b]) {
    p.on("pageerror", (e) => errors.push(e.message));
  }
  await register(a, "iris");
  await register(b, "tito");
  await compose(b);
  await b.click("#invitations summary");
  await b.click("#issue");
  await expect(b.locator("#inviteCode")).toBeVisible();
  await requestConversation(a, b, await b.innerText("#inviteCode"));
  await a.click("#trust");
  await send(a, "conteúdo sintético denunciado");
  await expect(b.locator("#messages")).toContainText("denunciado");
  await b.click("#info");
  await expect(b.locator("#consentProof")).toContainText("verificados neste navegador");
  await b.click("#openReport");
  await expect(b.locator("#report [name=attach]")).not.toBeChecked();
  await expect(b.locator("#reportPreview")).toContainText("Mensagens: nenhuma");
  await expect(b.locator("#reportPreview")).not.toContainText("denunciado");
  await b.check("#report [name=attach]");
  await b.fill("#report [name=note]", "descrição sintética");
  await expect(b.locator("#reportPreview")).toHaveText(
    /Motivo: Spam\nDescrição: descrição sintética\nMensagem: conteúdo sintético denunciado$/,
  );
  expect(await inspect(b)).toEqual([]);
  await b.screenshot({ path: info.outputPath("report.png"), animations: "disabled" });
  const sent = b.waitForRequest("**/report");
  await b.click("#report button[type=submit]");
  const report = (await sent).postDataJSON();
  expect(Object.keys(report).sort()).toEqual(["category", "excerpts", "note", "peer"]);
  expect(report.excerpts).toEqual(["conteúdo sintético denunciado"]);
  await expect(b.locator("#notice")).toContainText("Denúncia registrada");
  await a.click("#login");
  await a.click("#account summary");
  await expect(a.locator("#password .accountName")).toHaveValue(accesses.get("iris") ?? "");
  const next = randomBytes(12).toString("hex");
  await a.fill("#password [name=password]", password);
  await a.fill("#password [name=next]", next);
  await a.fill("#password [name=again]", next);
  await a.screenshot({
    path: info.outputPath("account.png"),
    animations: "disabled",
    fullPage: true,
  });
  await a.click("#password button[type=submit]");
  await expect(a.locator("#begin")).toBeVisible();
  await a.click("#login");
  await a.fill("[name=name]", accesses.get("iris") ?? "");
  await a.fill("#access [name=password]", next);
  await a.fill("[name=phrase]", phrase);
  await a.click("#submit");
  await expect(a.locator("#connection")).toContainText("Conectado");
  await a.click("#login");
  await a.getByText("Excluir conta", { exact: true }).click();
  await delayConfirmation(a, "erase");
  await a.fill("#erase [name=password]", next);
  await a.click("#erase button[type=submit]");
  await a.click("#askYes");
  await expect(a.locator("#begin")).toBeVisible();
  await expect(b.locator("#sessionLabel")).toContainText("indisponível");
  await expect(b.locator("[name=text]")).toBeDisabled();
  expect(
    await a.evaluate(async () => {
      const open = indexedDB.open("entrelace");
      await new Promise((resolve) => (open.onsuccess = resolve));
      const read = open.result.transaction("devices").objectStore("devices").count();
      await new Promise((resolve) => (read.onsuccess = resolve));
      return read.result;
    }),
  ).toBe(0);
  for (const p of [a, b])
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await a.close();
  await b.close();
});
async function delayConfirmation(page: Page, action: string) {
  await page.route(`**/${action}`, async (route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({ response });
  });
}
for (const abort of [false, true])
  test(
    abort
      ? "should_warn_when_local_revocation_aborts"
      : "should_clear_vault_when_revocation_closes_socket_first",
    async ({ page }) => {
      await register(page, "testeRevoga");
      if (abort)
        await page.evaluate(() => {
          const remove = IDBObjectStore.prototype.delete;
          IDBObjectStore.prototype.delete = function (key) {
            const result = remove.call(this, key);
            if (this.name === "devices" && String(key).startsWith("revision:"))
              this.transaction.abort();
            return result;
          };
        });
      await delayConfirmation(page, "revoke");
      await page.click("#login");
      await page.getByText("Revogar este dispositivo", { exact: true }).click();
      await page.fill("#revoke [name=password]", password);
      await page.click("#revoke button[type=submit]");
      await page.click("#askYes");
      await expect(page.locator("#begin")).toBeVisible();
      expect(
        await page.evaluate(async () => {
          const open = indexedDB.open("entrelace");
          await new Promise((resolve) => (open.onsuccess = resolve));
          const read = open.result.transaction("devices").objectStore("devices").count();
          await new Promise((resolve) => (read.onsuccess = resolve));
          return read.result;
        }),
      ).toBe(abort ? 2 : 0);
      if (abort) await expect(page.getByText(/cofre local pode permanecer/)).toBeVisible();
    },
  );
test("should_record_passkey_limit_when_origin_is_an_ip_address", async ({ page }) => {
  await page.goto("/");
  const outcome = await page.evaluate(async () => {
    try {
      await navigator.credentials.create({
        publicKey: {
          challenge: new Uint8Array(32),
          rp: { name: "Entrelace" },
          user: { id: new Uint8Array(16), name: "teste", displayName: "teste" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
          timeout: 2000,
        },
      });
      return "ok";
    } catch (error) {
      return (error as Error).name;
    }
  });
  expect(outcome).toBe("SecurityError");
});
