// Catálogo local dos componentes. Monta tudo em memória, só em loopback, e não entra no dist.
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const { outputFiles } = await build({
  entryPoints: ["apps/catalog/main.ts", "apps/catalog/catalog.css"],
  outdir: "out",
  entryNames: "[name]",
  bundle: true,
  format: "esm",
  external: ["/manrope.woff2"],
  target: "es2023",
  write: false,
});
const file = (name) => outputFiles.find((x) => x.path.endsWith(name)).contents;
const sprite = (await readFile("apps/web/index.html", "utf8")).match(
  /<svg class="sprite"[\s\S]*?<\/svg>\s*(?=<(?!symbol))/,
)[0];
const page = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Entrelace · Catálogo</title><link rel="stylesheet" href="/catalog.css"><script type="module" src="/main.js"></script></head><body>${sprite}<main id="catalog"></main></body></html>`;
const routes = {
  "/": ["text/html; charset=utf-8", page],
  "/main.js": ["text/javascript", file("main.js")],
  "/catalog.css": ["text/css", file("catalog.css")],
  "/manrope.woff2": [
    "font/woff2",
    await readFile(
      "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
    ),
  ],
};
const port = Number(process.env.PORT ?? 4181);
createServer((req, res) => {
  const found = routes[req.url ?? ""];
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; require-trusted-types-for 'script'; base-uri 'none'; frame-ancestors 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!found) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": found[0] }).end(found[1]);
}).listen(port, "127.0.0.1", () => console.log(`Catálogo em http://127.0.0.1:${port}`));
