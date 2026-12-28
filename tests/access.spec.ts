// Verificações automáticas de acessibilidade. Não substituem leitor de tela nem pessoas.
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChildProcess } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { launch } from "./launch.ts";
import { inspect } from "./inspect.ts";
// Um servidor por processo de teste, para permitir repetição em paralelo.
const port = String(4330 + Number(process.env.TEST_PARALLEL_INDEX ?? 0));
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server: ChildProcess;
test.beforeAll(async () => {
  const path = join(mkdtempSync(join(tmpdir(), "access-")), "test.sqlite");
  server = await launch(["apps/server/main.ts"], { DB_PATH: path, PORT: port });
});
test.afterAll(() => {
  server.kill();
});
for (const [theme, width] of [
  ["light", 1440],
  ["dark", 375],
  // Equivale a 1280 px com ampliação de 400 %.
  ["light", 320],
] as const)
  test(`should_pass_basic_checks_when_theme_is_${theme}_at_${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/");
    const problems: string[] = [];
    const collect = async (name: string) => {
      for (const x of await inspect(page)) problems.push(`${name}: ${x}`);
    };
    expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(
      theme === "dark",
    );
    await collect("início");
    for (const summary of await page.locator("#home summary").all()) await summary.click();
    for (const name of ["Cifrar", "Transmitir", "Abrir"]) {
      await page.locator("#journeyDemo .controls").getByRole("button", { name }).click();
      await expect(page.locator("#journeyDemo [aria-current]")).toContainText(name);
      await collect(name);
    }
    for (const name of ["lab", "docs"]) {
      await page.locator(`nav [data-page=${name}]`).click();
      await collect(name);
    }
    await page.locator("nav [data-page=lab]").click();
    await page.selectOption("#study", "sessions");
    await collect("sessões");
    await page.click("[data-mode=concepts]");
    for (const summary of await page.locator("#concepts summary").all()) await summary.click();
    await collect("conceitos");
    await page.click("[data-mode=explore]");
    for (const id of ["trace", "sessionTrace", "relationTrace", "recordTrace"]) {
      await page.click(`#${id}`);
      await expect(page.locator(`#${id}[aria-pressed=true]`)).toBeEnabled({ timeout: 20000 });
      await collect(id);
    }
    await page.click("[data-mode=simulate]");
    await page.check("#swap input[value=swap]");
    await expect(page.locator(".prints .verdict")).toContainText("não batem");
    await collect("simulador");
    await page.click("[data-mode=evidence]");
    for (const summary of await page.locator("#evidence summary").all()) await summary.click();
    await collect("evidências");
    await page.locator(".brand").click();
    await page.click("#begin");
    await collect("cadastro");
    expect(problems).toEqual([]);
  });
test("should_report_when_a_defect_is_introduced", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const button = document.createElement("button");
    const text = document.createElement("p");
    text.textContent = "texto fraco";
    text.style.color = "rgb(200,200,200)";
    const title = document.createElement("h6");
    title.textContent = "salto";
    document.querySelector("main section:not([hidden])")?.append(button, text, title);
  });
  const found = (await inspect(page)).join();
  for (const kind of ["sem nome", "contraste", "salto de título"]) expect(found).toContain(kind);
});
for (const [theme, width] of [
  ["light", 1440],
  ["dark", 375],
] as const)
  test(`should_pass_basic_checks_when_signed_in_with_${theme}_at_${width}`, async ({ browser }) => {
    const options = {
      baseURL: `http://127.0.0.1:${port}`,
      viewport: { width, height: 800 },
      colorScheme: theme,
      reducedMotion: "reduce",
    } as const;
    const problems: string[] = [];
    const password = randomBytes(12).toString("hex"),
      phrase = randomBytes(12).toString("hex");
    const enter = async (p: Page) => {
      await p.fill("#accountPassword", password);
      await p.fill("#vaultPhrase", phrase);
      await p.click("#submit");
    };
    const collect = async (p: Page, name: string) => {
      for (const x of await inspect(p)) problems.push(`${name}: ${x}`);
    };
    const [a, b] = await Promise.all(
      [1, 2].map(async () => {
        const p = await browser.newPage(options);
        await p.goto("/");
        await p.click("#begin");
        await enter(p);
        await expect(p.locator("#saved")).toBeVisible();
        await collect(p, "credenciais");
        await p.click("#saved");
        await enter(p);
        await expect(p.locator("#connection")).toHaveText("Conectado ao servidor");
        return p;
      }),
    );
    const compose = async (p: Page) => {
      if (!(await p.locator("#search").isVisible())) await p.click("#add");
    };
    await collect(a, "primeiro acesso");
    await compose(a);
    await a.click("#invitations summary");
    await a.click("#independent summary");
    await a.fill("#offerAlias", "Horizonte");
    await a.click("#offer button");
    await expect(a.locator("#offerCode")).toBeVisible();
    await collect(a, "nova conversa");
    // Convite independente colado no campo comum leva ao formulário certo, sem consultar o servidor.
    await compose(b);
    await b.fill("#peerInput", await a.innerText("#offerCode"));
    await b.keyboard.press("Enter");
    await expect(b.locator("#notice")).toContainText("relação independente");
    await expect(b.locator("#joinCode")).toHaveValue(/^r3\./);
    await collect(b, "aviso");
    await b.locator("#joinCode").focus();
    await b.keyboard.press("Enter");
    await a.click("#requests [data-status=candidate]");
    await collect(a, "pedido");
    await a.click("#trust");
    await expect(a.locator("#conversation")).toBeVisible();
    await b.locator("#contacts button", { hasText: "Horizonte" }).click();
    // Teclado: quebra de linha, envio, inspeção e retorno do foco.
    await a.locator("#composer textarea").focus();
    await a.keyboard.type("primeira");
    await a.keyboard.press("Shift+Enter");
    await a.keyboard.type("segunda");
    await a.keyboard.press("Enter");
    await expect(b.locator("#messages p")).toContainText("primeira\nsegunda");
    await collect(a, "conversa");
    await a.click("#session summary");
    await collect(a, "sessão");
    await a.locator("#messages button").focus();
    await a.keyboard.press("Enter");
    await expect(a.locator("#inspector")).toBeVisible();
    await collect(a, "inspetor");
    await a.keyboard.press("Escape");
    await expect(a.locator("#messages button")).toBeFocused();
    // Perfil do contato e confirmação. Escape fecha um painel por vez e devolve o foco.
    await a.locator("#info").focus();
    await a.keyboard.press("Enter");
    await expect(a.locator("#verify")).toBeVisible();
    await collect(a, "perfil do contato");
    await a.click("#endRelation");
    await expect(a.locator("#askNo")).toBeFocused();
    await collect(a, "confirmação");
    await a.keyboard.press("Escape");
    await expect(a.locator("#ask")).toBeHidden();
    await expect(a.locator("#endRelation")).toBeFocused();
    await a.keyboard.press("Escape");
    await expect(a.locator("#info")).toBeFocused();
    await expect(a.locator("#composer textarea")).toBeEnabled();
    await a.click("#login");
    for (const summary of await a.locator("#settings summary").all()) await summary.click();
    await collect(a, "conta");
    await expect(a.locator("#erase input")).toHaveAccessibleDescription(/Cópias dos contatos/);
    await expect(a.locator("#revoke input")).toHaveAccessibleDescription(/código de recuperação/);
    // Recarregar encerra a sessão. O cofre exige a frase de novo.
    await a.reload();
    await expect(a.locator("#begin")).toBeVisible();
    expect(problems).toEqual([]);
    await a.close();
    await b.close();
  });
test("should_explain_when_access_fields_are_invalid", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") posts.push(r.url());
  });
  await page.goto("/");
  await page.click("#begin");
  await page.locator("#accountPassword").pressSequentially("curta");
  await page.keyboard.press("Enter");
  await expect(page.locator("#accountPasswordError")).toContainText("Faltam 7 caracteres");
  await expect(page.locator("#accountPassword")).toBeFocused();
  const same = randomBytes(12).toString("hex");
  await page.fill("#accountPassword", same);
  await page.fill("#vaultPhrase", same);
  await page.click("#submit");
  await expect(page.locator("#vaultPhraseError")).toContainText("diferente da senha");
  await page.getByRole("button", { name: "Mostrar senha da conta" }).click();
  await expect(page.locator("#accountPassword")).toHaveAttribute("type", "text");
  await page.click("#switch");
  await expect(page.locator("#accountPassword")).toHaveAttribute("type", "password");
  await expect(page.locator("#vaultPhraseError")).toHaveCount(0);
  expect(
    await page.locator("#vaultPhrase").evaluate((el: HTMLInputElement) => el.validity.customError),
  ).toBe(false);
  await page.locator("#reset").press("Enter");
  await expect(page.locator("#recoveryInput")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#recoveryInput")).toHaveAccessibleDescription(
    /Vale uma vez.*Preencha este campo/,
  );
  expect(posts).toEqual([]);
});
