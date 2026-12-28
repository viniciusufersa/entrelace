// Verificações automáticas de acessibilidade. Não substituem leitor de tela nem pessoas.
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChildProcess } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { launch } from "./launch.ts";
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
const inspect = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const visible = (e: Element) => e.checkVisibility({ visibilityProperty: true });
    const describe = (e: Element) =>
      `${e.tagName.toLowerCase()}#${e.id} ${(e.textContent ?? "").trim().slice(0, 40)}`;
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) found.push(`id ${id}`);
    for (const e of document.querySelectorAll("button,a,input,select,textarea,summary")) {
      if (!visible(e)) continue;
      const field = e as HTMLInputElement;
      const labelled = (e.getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join("");
      const name =
        e.getAttribute("aria-label") ||
        labelled ||
        [...(field.labels ?? [])].map((l) => l.textContent).join("") ||
        (/BUTTON|A|SUMMARY/.test(e.tagName) ? e.textContent : "");
      if (!name?.trim()) found.push(`sem nome ${describe(e)}`);
      const box = e.getBoundingClientRect();
      const target = field.labels?.[0]?.getBoundingClientRect() ?? box;
      // Links dentro de texto estão fora do critério 2.5.8.
      if (e.tagName !== "A" && Math.max(box.height, target.height) < 24)
        found.push(`alvo pequeno ${describe(e)}`);
    }
    const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = (c: number[]) =>
      [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => {
        const v = c[i] / 255;
        return sum + w * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      }, 0);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const e = node.parentElement;
      if (!e || !node.textContent?.trim() || !visible(e) || e.closest(":disabled,svg,option"))
        continue;
      const style = getComputedStyle(e);
      if (!style.color.startsWith("rgb")) continue;
      let holder: Element | null = e;
      let back = [255, 255, 255];
      while (holder) {
        const s = getComputedStyle(holder);
        const c = parse(s.backgroundColor);
        // Fundos com imagem ou transparência parcial exigem avaliação visual.
        if (s.backgroundImage !== "none") break;
        if (c.length === 3 || c[3] === 1) {
          back = c;
          break;
        }
        holder = holder.parentElement;
      }
      const [light, dark] = [luminance(parse(style.color)), luminance(back)].sort((a, b) => b - a);
      const ratio = (light + 0.05) / (dark + 0.05);
      const size = Number.parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) found.push(`contraste ${ratio.toFixed(2)} ${describe(e)}`);
    }
    let level = 0;
    for (const h of document.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      if (!visible(h)) continue;
      const next = Number(h.tagName[1]);
      if (level && next > level + 1) found.push(`salto de título ${describe(h)}`);
      level = next;
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push("rolagem horizontal");
    if (!document.documentElement.lang) found.push("sem idioma");
    return [...new Set(found)];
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
    for (const name of ["lab", "docs"]) {
      await page.locator(`nav [data-page=${name}]`).click();
      await collect(name);
    }
    await page.locator("nav [data-page=lab]").click();
    await page.selectOption("#study", "sessions");
    await collect("sessões");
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
        await expect(p.locator("#connection")).toHaveText("Conectado");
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
    await a.click("#login");
    for (const summary of await a.locator("#settings summary").all()) await summary.click();
    await collect(a, "conta");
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
  expect(posts).toEqual([]);
});
