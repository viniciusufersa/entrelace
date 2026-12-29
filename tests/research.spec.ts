import { test, expect } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChildProcess } from "node:child_process";
import { launch } from "./launch.ts";

const port = String(4360 + Number(process.env.TEST_PARALLEL_INDEX ?? 0));
test.use({ baseURL: `http://127.0.0.1:${port}` });
let server: ChildProcess;
test.beforeAll(async () => {
  server = await launch(["apps/server/main.ts"], {
    DB_PATH: join(mkdtempSync(join(tmpdir(), "research-")), "test.sqlite"),
    PORT: port,
  });
});
test.afterAll(() => server.kill());
test("should_inspect_archived_results_and_run_synthetic_exposure", async ({ page }) => {
  await page.goto("/");
  await page.click("[data-page=lab]");
  await page.getByRole("tab", { name: "Observatório" }).click();
  await expect(page.locator("#observatory")).toContainText("X-Wing");
  await page.locator("#observatory select").selectOption("encBytes");
  await page.locator("#observatory").getByRole("button", { name: "X-Wing" }).click();
  await expect(page.locator("#observatory")).toContainText("1.120");
  const download = page.waitForEvent("download");
  await page.locator("#observatory").getByRole("button", { name: "Exportar resultado" }).click();
  expect((await download).suggestedFilename()).toBe("entrelace-observatory.json");
  await page.getByRole("tab", { name: "Verificação formal" }).click();
  await page.locator("#formalExplorer select").selectOption("trace");
  await page.locator("#formalExplorer").getByRole("button", { name: "Próximo" }).click();
  await expect(page.locator("#formalExplorer [role=status]")).toContainText("Estado 2");
  await page.locator("#formalExplorer select").selectOption("proof");
  await expect(page.locator("#formalExplorer")).toContainText("is false.");
  await page.getByRole("tab", { name: "Adversário" }).click();
  await page.locator("#adversary select").selectOption("persistent");
  await page.locator("#adversary").getByRole("button", { name: "Executar cenário" }).click();
  await expect(page.locator("#adversary [role=status]")).toContainText("Ensaio concluído", {
    timeout: 30000,
  });
  await expect(page.locator("#adversary")).toContainText("Cópia nova abre o novo envelope");
});
