import { createHash } from "node:crypto";
import pkg from "./package.json" with { type: "json" };
import { build } from "esbuild";
import { copyFile, readFile, writeFile } from "node:fs/promises";
const labLock = JSON.parse(await readFile("apps/lab/mls/package-lock.json", "utf8")).packages;
const versions = Object.fromEntries(
  Object.entries(labLock)
    .filter(([path]) => path)
    .map(([path, p]) => [path.replace("node_modules/", ""), p.version]),
);
const archive = {};
for (const path of [
  "research/evidencias/lote-c/samples.csv",
  "research/evidencias/lote-c/tlc.txt",
  "research/evidencias/proverif-v1.txt",
  "research/evidencias/proverif-v3.txt",
  "research/evidencias/outbox-exemplo.txt",
  ...["Outbox", "Continuity", "Witness"].flatMap((name) =>
    ["tla", "cfg"].map((ext) => `research/formal/${name}.${ext}`),
  ),
]) {
  const text = (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
  archive[path] = { text, sha256: createHash("sha256").update(text).digest("hex") };
}
await build({
  define: {
    LAB_ARCHIVE: JSON.stringify(archive),
    LAB_RELAY_HASH: JSON.stringify(
      createHash("sha256")
        .update((await readFile("packages/relay.ts", "utf8")).replaceAll("\r\n", "\n"))
        .digest("hex"),
    ),
    LAB_VERSIONS: JSON.stringify(pkg.dependencies),
    MLS_VERSIONS: JSON.stringify(versions),
  },
  entryPoints: [
    "apps/web/main.ts",
    "apps/lab/worker.ts",
    "apps/lab/adversary-worker.ts",
    "apps/lab/mls/sessions-worker.ts",
    "apps/web/style.css",
  ],
  outdir: "dist",
  entryNames: "[name]",
  bundle: true,
  format: "esm",
  minify: true,
  external: ["node:crypto", "/manrope.woff2", "@hpke/dhkem-x448", "@hpke/chacha20poly1305"],
  target: "es2023",
});
let html = await readFile("apps/web/index.html", "utf8");
for (const file of ["main.js", "style.css"]) {
  const hash = createHash("sha384")
    .update(await readFile(`dist/${file}`))
    .digest("base64");
  html = html.replace(`="/${file}"`, `="/${file}" integrity="sha384-${hash}"`);
}
await writeFile("dist/index.html", html.replaceAll("\r\n", "\n"));
const notices = [];
for (const name of [
  "@hpke/common",
  "@hpke/core",
  "@hpke/ml-kem",
  "@hpke/hybridkem-x-wing",
  "mlkem",
  "zod",
  "ws",
]) {
  notices.push(name, await readFile(`node_modules/${name}/LICENSE`, "utf8"));
}
for (const [path, p] of Object.entries(labLock))
  if (path)
    notices.push(`${path} ${p.version}`, await readFile(`apps/lab/mls/${path}/LICENSE`, "utf8"));
await writeFile("dist/licenses.txt", notices.join("\n\n"));
await copyFile(
  "node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2",
  "dist/manrope.woff2",
);
await copyFile("node_modules/@fontsource-variable/manrope/LICENSE", "dist/font-license.txt");
