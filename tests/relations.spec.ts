import type { ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type Page } from "@playwright/test";
import { launch } from "./launch.ts";
// Um servidor por processo de teste, para permitir repetição em paralelo.
const port = String(4310 + Number(process.env.TEST_PARALLEL_INDEX ?? 0));
const baseURL = `http://127.0.0.1:${port}`;
const path = join(mkdtempSync(join(tmpdir(), "relations-")), "test.sqlite");
test.use({ baseURL });
let server: ChildProcess;
test.beforeAll(async () => {
  server = await launch(["apps/server/main.ts"], { DB_PATH: path, PORT: port });
});
test.afterAll(() => {
  server.kill();
});
const password = randomBytes(12).toString("hex"),
  phrase = randomBytes(12).toString("hex");
async function enter(p: Page) {
  await p.fill("#access [name=password]", password);
  await p.fill("#access [name=phrase]", phrase);
  await p.click("#submit");
}
async function register(p: Page) {
  await p.goto("/");
  await p.click("#begin");
  await enter(p);
  await p.click("#saved");
  await enter(p);
  await expect(p.locator("#connection")).toContainText("Conectado");
}
async function send(p: Page, text: string) {
  await p.fill("#composer [name=text]", text);
  await p.click("#composer button");
}
const fits = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
test("should_talk_without_server_relation_when_using_an_independent_invitation", async ({
  browser,
}, info) => {
  const a = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 } });
  const b = await browser.newPage({ baseURL, viewport: { width: 375, height: 812 } });
  const problems: string[] = [];
  const authenticated: string[] = [];
  let relayed = 0;
  for (const p of [a, b]) {
    p.on("pageerror", (e) => problems.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") problems.push(m.text());
    });
    p.on("request", (r) => {
      if (!r.url().endsWith("/relay")) return;
      relayed++;
      if (r.headers().authorization || r.headers().cookie) authenticated.push(r.url());
      if (/sintétic|Horizonte|Nuvem/.test(r.postData() ?? "")) problems.push("texto aberto");
    });
    await register(p);
  }
  const shot = (p: Page, name: string) =>
    p.screenshot({ path: info.outputPath(name), animations: "disabled" });
  await a.click("#independent summary");
  await a.fill("#offer [name=alias]", "Horizonte");
  await a.click("#offer button");
  await expect(a.locator("#offerCode")).toHaveText(/^r3\.[\w-]{128}$/);
  await shot(a, "offer.png");
  expect(await fits(a)).toBe(true);
  const invite = await a.innerText("#offerCode");
  await a.click("#login");
  await expect(a.locator("#offerCode")).toBeEmpty();
  await a.click('nav [data-page="chat"]');
  await expect(a.locator("#offerResult")).toBeHidden();
  await b.click("#add");
  await b.click("#independent summary");
  await b.fill("#join [name=code]", `${invite.slice(0, -4)}AAAA`);
  await b.click("#join button");
  await expect(b.locator("#notice")).toContainText("não correspondem ao convite");
  await b.fill("#offer [name=alias]", "Nuvem");
  await b.fill("#join [name=code]", invite);
  await shot(b, "join.png");
  expect(await fits(b)).toBe(true);
  await b.click("#join button");
  await expect(b.locator("#notice")).toContainText("Aguarde o aceite");
  await a.click("#requests [data-status=candidate]");
  await expect(a.locator("#who")).toHaveText("Nuvem");
  await expect(a.getByText("pode se passar por esta pessoa")).toBeVisible();
  const theirs = await a.innerText("#theirs");
  await shot(a, "candidate.png");
  await a.click("#trust");
  await expect(a.locator("#peerName")).toHaveText("Nuvem");
  await b.locator("#contacts button", { hasText: "Horizonte" }).click();
  await b.click("#info");
  expect(await b.innerText("#own")).toBe(theirs);
  await b.click("#close");
  await send(a, "conteúdo sintético um");
  await expect(b.locator("#messages")).toContainText("conteúdo sintético um");
  await send(b, "conteúdo sintético dois");
  await expect(a.locator("#messages")).toContainText("conteúdo sintético dois");
  await expect(a.locator("#messages p").first()).toContainText("Enviada");
  await a.click("#info");
  await a.click("#rotate");
  await a.click("#askYes");
  await expect(b.locator("#verificationStatus")).toContainText("renovadas com assinatura");
  await send(b, "conteúdo sintético após renovar");
  await expect(a.locator("#messages")).toContainText("após renovar");
  await a.locator("#messages button").last().focus();
  await a.keyboard.press("Enter");
  await expect(a.locator("#proof")).toContainText("Ed25519 e ML-DSA-65");
  await expect(a.locator("#proof")).toContainText("na sequência esperada");
  await shot(a, "inspector.png");
  await a.keyboard.press("Escape");
  await shot(a, "chat.png");
  await shot(b, "chat-mobile.png");
  await b.click("#theme");
  await shot(b, "chat-mobile-dark.png");
  for (const p of [a, b]) expect(await fits(p)).toBe(true);

  // Saída, entrega diferida e retomada pelo cofre.
  await b.click("#login");
  await b.click("#leave");
  await send(a, "conteúdo sintético diferido");
  await b.click("#login");
  const access = await b.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("entrelace");
        open.onsuccess = () => {
          const keys = open.result.transaction("devices").objectStore("devices").getAllKeys();
          keys.onsuccess = () => {
            open.result.close();
            resolve(String(keys.result.find((k) => !String(k).startsWith("revision:"))));
          };
        };
      }),
  );
  await b.fill("#accessId", access);
  await enter(b);
  await b.locator("#contacts button", { hasText: "Horizonte" }).click();
  await expect(b.locator("#messages")).toContainText("diferido");

  const db = new DatabaseSync(path, { readOnly: true });
  expect(db.prepare("SELECT count(*) n FROM relations").get()?.n).toBe(0);
  expect(db.prepare("SELECT count(*) n FROM queue").get()?.n).toBe(0);
  expect(db.prepare("SELECT count(*) n FROM channel").get()?.n).toBe(0);
  db.close();
  await a.click("#info");
  await a.click("#endRelation");
  await a.click("#askYes");
  await expect(a.locator("#sessionLabel")).toContainText("Você encerrou");
  await expect(b.locator("#sessionLabel")).toContainText("O contato encerrou");
  await expect(b.locator("#composer [name=text]")).toBeDisabled();
  expect(authenticated).toEqual([]);
  expect(relayed).toBeGreaterThan(5);
  // O 404 do convite adulterado é registrado pelo próprio navegador quando ocorre.
  expect(problems.filter((x) => !x.includes("404"))).toEqual([]);
  await a.close();
  await b.close();
});
test("should_restore_relations_when_encrypted_copy_moves_to_a_new_browser", async ({
  browser,
}, info) => {
  const [a, b, c] = await Promise.all([1, 2, 3].map(() => browser.newPage({ baseURL })));
  for (const p of [a, b, c]) {
    await register(p);
  }
  await a.click("#independent summary");
  await a.click("#offer button");
  await expect(a.locator("#offerCode")).toHaveText(/^r3/);
  await b.click("#independent summary");
  await b.fill("#join [name=code]", await a.innerText("#offerCode"));
  await b.click("#join button");
  await a.click("#requests [data-status=candidate]");
  await a.click("#trust");
  await b.locator("#contacts button").first().click();
  await b.click("#login");
  await b.click("#copies summary");
  await b.fill("#copy [name=phrase]", `${phrase} copia`);
  const download = b.waitForEvent("download");
  await b.click("#copy button[type=submit]");
  const file = info.outputPath("copia.json");
  await (await download).saveAs(file);
  await b.close();
  await c.click("#login");
  await c.click("#copies summary");
  await c.fill("#copy [name=phrase]", `${phrase} copia`);
  await c.setInputFiles("#copy [name=file]", file);
  await c.click("#copy button[type=submit]");
  await expect(c.locator("#notice")).toContainText("1 relação(ões) restaurada(s)");
  await c.click("#returnChat");
  await c.locator("#contacts button").first().click();
  await c.click("#info");
  await c.click("#rotate");
  await c.click("#askYes");
  await expect(c.locator("#verificationStatus")).toContainText("exclusivas");
  await send(c, "conteúdo sintético de outro navegador");
  await expect(a.locator("#messages")).toContainText("de outro navegador");
  await a.close();
  await c.close();
});
