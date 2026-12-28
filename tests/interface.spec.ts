import type { ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launch } from "./launch.ts";
const port = String(4350 + Number(process.env.TEST_PARALLEL_INDEX ?? 0));
const baseURL = `http://127.0.0.1:${port}`;
test.use({ baseURL });
let server: ChildProcess;
test.beforeAll(async () => {
  const path = join(mkdtempSync(join(tmpdir(), "interface-")), "test.sqlite");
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
async function relate(a: Page, b: Page, first: string, second: string) {
  for (const [p, name] of [
    [a, first],
    [b, second],
  ] as const) {
    if (!(await p.locator("#search").isVisible())) await p.click("#add");
    if (!(await p.locator("#offer").isVisible())) await p.click("#independent summary");
    await p.fill("#offerAlias", name);
  }
  await a.click("#offer button");
  await expect(a.locator("#offerCode")).toHaveText(/^r3/);
  await b.fill("#joinCode", await a.innerText("#offerCode"));
  await b.click("#join button");
  await a.click("#requests [data-status=candidate]");
  await a.click("#trust");
  await expect(a.locator("#peerName")).toHaveText(second);
  await b.locator("#contacts button", { hasText: first }).click();
}
const field = "#composer textarea";
test("should_keep_drafts_apart_and_refuse_before_sending_when_text_is_too_long", async ({
  browser,
}) => {
  const [a, b] = await Promise.all([1, 2].map(() => browser.newPage()));
  await Promise.all([a, b].map(register));
  await relate(a, b, "Sol", "Lua");
  await relate(a, b, "Rio", "Mar");
  const go = (name: string) => a.locator("#contacts button", { hasText: name }).click();
  const send = a.locator("#composer button");
  await go("Lua");
  await expect(send).toBeDisabled();
  await a.fill(field, "rascunho para Lua");
  await go("Mar");
  await expect(a.locator(field)).toHaveValue("");
  await a.fill(field, "rascunho para Mar");
  await go("Lua");
  await expect(a.locator(field)).toHaveValue("rascunho para Lua");
  // Nada do que foi digitado é gravado nem enviado.
  expect(await a.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    "rascunho",
  );
  await expect(b.locator("#messages p")).toHaveCount(0);
  // 2.100 letras acentuadas cabem no limite de caracteres, mas passam do limite em bytes.
  await a.fill(field, "é".repeat(2100));
  await expect(a.locator("#composeCount")).toContainText("Passou 104 de 4096 bytes");
  await expect(send).toBeDisabled();
  await a.fill(field, "é".repeat(2048));
  await expect(send).toBeEnabled();
  await send.click();
  await expect(a.locator(field)).toHaveValue("");
  await expect(a.locator("#messages p")).toHaveCount(1);
  await go("Mar");
  await expect(a.locator(field)).toHaveValue("rascunho para Mar");
  await a.close();
  await b.close();
});
test("should_preserve_reading_and_selection_when_messages_arrive", async ({ browser }) => {
  const [a, b] = await Promise.all(
    [1, 2].map(() => browser.newPage({ viewport: { width: 375, height: 600 } })),
  );
  await Promise.all([a, b].map(register));
  await relate(a, b, "Sol", "Lua");
  const send = async (p: Page, text: string) => {
    await p.fill(field, text);
    await p.keyboard.press("Enter");
    await expect(p.locator(field)).toHaveValue("");
  };
  for (let i = 1; i <= 8; i++) await send(a, `linha ${i}\ncontinua\ntermina`);
  await expect(b.locator("#messages p")).toHaveCount(8);
  const position = () => b.locator("#messages").evaluate((e) => e.scrollTop);
  expect(await position()).toBeGreaterThan(0);
  await b.locator("#messages").evaluate((e) => {
    e.scrollTop = 0;
    getSelection()?.selectAllChildren(e.querySelector("p span") as Element);
  });
  await send(a, "mensagem nova");
  await expect(b.locator("#latest")).toBeVisible();
  expect(await position()).toBe(0);
  expect(await b.evaluate(() => getSelection()?.toString())).toContain("linha 1");
  await b.click("#latest");
  await expect(b.locator("#latest")).toBeHidden();
  await expect(b.locator("#messages p").last()).toBeInViewport();
  // Sem rede, o aviso aparece junto à conversa e o texto continua no campo.
  await b.route("**/relay", (route) => route.abort());
  await b.route("**/sync", (route) => route.abort());
  await b.fill(field, "ainda não enviada");
  await b.keyboard.press("Enter");
  await expect(b.locator("#sendError")).not.toBeEmpty();
  await expect(a.locator("#messages")).not.toContainText("ainda não enviada");
  await a.close();
  await b.close();
});
test("should_close_the_session_when_nobody_uses_the_page", async ({ page }) => {
  await page.clock.install();
  await register(page);
  await page.click("#login");
  await expect(page.locator("#idle")).toHaveValue("30");
  await page.clock.fastForward("29:30");
  await expect(page.locator("#notice")).toContainText("encerrada em 1 minuto");
  await page.keyboard.press("Shift");
  await page.clock.fastForward("20:00");
  await expect(page.locator("#settings")).toBeVisible();
  const closed = page.waitForRequest("**/logout");
  await page.clock.fastForward("11:00");
  await closed;
  await expect(page.locator("#begin")).toBeVisible();
  await expect(page.locator("#notice")).toContainText("falta de uso");
});
test("should_explain_with_real_limits_when_demonstrations_use_only_the_keyboard", async ({
  page,
}) => {
  const requests: string[] = [];
  const problems: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") requests.push(r.url());
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const layers = page.locator(".layerList button");
  await expect(layers).toHaveText(["Messenger", "Identity", "Core", "Privacy", "Crypto Lab"]);
  await layers.nth(3).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".layerText h3")).toHaveText("Privacy");
  await expect(page.locator(".layer.on")).toHaveCount(1);
  expect(
    await page
      .locator(".layer .body")
      .first()
      .evaluate((e) => getComputedStyle(e).transitionProperty),
  ).toBe("none");

  const next = page.locator("#journeyDemo .controls .primary");
  await page.getByRole("button", { name: "Levo o livro amanhã" }).click();
  await next.focus();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Enter");
    await expect(page.locator("#journeyDemo [aria-current]")).toContainText(
      ["Cifrar", "Transmitir", "Abrir"][i],
    );
  }
  const ends = page.locator("#journeyDemo .ends > div");
  await expect(ends.nth(1)).not.toContainText("livro");
  await expect(ends.nth(2)).toContainText("Levo o livro amanhã");
  await expect(page.getByRole("button", { name: "Recomeçar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();

  const size = page.locator("#views .sight > div", { hasText: "Tamanho" });
  await expect(size).toContainText("Exato");
  await page.locator("#views .profile").getByRole("radio", { name: "Relação v3" }).check();
  await expect(size).toContainText("duas possíveis");
  await expect(page.locator("#views .sight > div", { hasText: /^Horário/ })).toContainText(
    "Visível",
  );

  await page.click("nav [data-page=lab]");
  await page.click("[data-mode=simulate]");
  // Mesmas respostas de tests/exposure.test.ts: 1 a 4 antes da cópia, 7 e 8 depois da renovação.
  const fates = () => page.locator(".timeline li:not(.event) span").allInnerTexts();
  const pattern = async (profile: string, renew: string, attacker = "passive") => {
    // Opções que não se aplicam ao perfil ficam desabilitadas. Aqui a ordem evita esse estado.
    const pick = (id: string, value: string) => page.check(`${id} input[value=${value}]`);
    await pick("#evoProfile", "mls");
    await pick("#evoRenew", "exposed");
    await pick("#evoAttacker", attacker);
    await pick("#evoRenew", renew);
    await pick("#evoProfile", profile);
    return (await fates())
      .map((x) => ({ abre: "A", "não abre": "-", "sem ensaio": "?" })[x])
      .join("");
  };
  expect(await pattern("mls", "exposed")).toBe("----AA--");
  expect(await pattern("mls", "other")).toBe("----AAAA");
  expect(await pattern("mls", "exposed", "active")).toBe("----AA??");
  expect(await pattern("v3", "exposed")).toBe("AAAAAA--");
  expect(await pattern("v3", "none")).toBe("AAAAAAAA");
  expect(await pattern("v1", "exposed")).toBe("AAAAAAAA");
  await page.locator("#compare").scrollIntoViewIfNeeded();
  await page.check("#swap input[value=honest]");
  await expect(page.locator(".prints .verdict")).toContainText("batem");
  await expect(page.locator(".prints mark")).toHaveCount(0);
  await page.check("#swap input[value=swap]");
  await expect(page.locator(".prints .failed")).toContainText("não batem");
  expect(requests).toEqual([]);
  expect(problems).toEqual([]);
});
test("should_show_recorded_sample_when_pointer_crosses_chart", async ({ page }) => {
  await page.goto("/");
  await page.click("[data-page=lab]");
  await page.fill("#count", "8");
  await page.click("#run");
  await expect(page.locator("#bars .speck").first()).toBeAttached({ timeout: 40000 });
  // O valor da dica precisa existir nos dados gravados desta execução.
  const recorded = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((x) => x.startsWith("entrelace.lab.v2."));
    const run = JSON.parse(localStorage.getItem(key ?? "") ?? "{}");
    return run.rows
      .filter((x: { algorithm: string }) => x.algorithm === "X-Wing")
      .flatMap((x: object) => Object.values(x))
      .filter((x: unknown) => typeof x === "number")
      .map((x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 4 }));
  });
  const chart = page.locator("#bars > div").nth(2);
  const box = await chart.locator("svg").boundingBox();
  if (!box) throw Error("Gráfico sem área.");
  for (const part of [0.1, 0.5, 0.9]) {
    await page.mouse.move(box.x + box.width * part, box.y + 15);
    const shown = (await chart.locator(".tip b").innerText()).replace(" ms", "");
    expect(recorded).toContain(shown);
    await expect(chart.locator(".speck.near")).toHaveCount(1);
  }
  await page.mouse.move(0, 0);
  await expect(chart.locator(".tip")).toBeHidden();
});
