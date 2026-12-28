// Verificações automáticas de acessibilidade. Não substituem leitor de tela nem pessoas.
import type { Page } from "@playwright/test";
export const inspect = (page: Page) =>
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
    // color-mix resulta em color(srgb r g b), com valores de 0 a 1.
    const parse = (c: string) =>
      (c.match(/[\d.]+/g) ?? []).map((x, i) =>
        c.startsWith("color(srgb") && i < 3 ? Number(x) * 255 : Number(x),
      );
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
