// Confere links relativos e âncoras dos documentos Markdown versionados.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "*.md"], {
  encoding: "utf8",
})
  .trim()
  .split("\n");
const slug = (t) =>
  t
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replaceAll(" ", "-");
const anchors = (path) =>
  [...readFileSync(path, "utf8").matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));
let failures = 0;
for (const file of files)
  for (const [, link] of readFileSync(file, "utf8").matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z]+:/.test(link)) continue;
    const [path, anchor] = decodeURI(link).split("#");
    const target = path ? normalize(join(dirname(file), path)) : file;
    if (
      existsSync(target) &&
      (!anchor || !target.endsWith(".md") || anchors(target).includes(anchor))
    )
      continue;
    failures++;
    console.log(`${file}: ${link}`);
  }
console.log(`${files.length} documentos, ${failures} links quebrados.`);
process.exitCode = failures ? 1 : 0;
