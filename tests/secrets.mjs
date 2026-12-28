import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const paths = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);
const pattern =
  /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|AKIA[A-Z0-9]{16}|(?:password|token|secret|apiKey)\s*[:=]\s*["'][^"'\n]{12,}["']/i;
for (const path of paths) {
  if (/\.(png|woff2)$/.test(path)) continue;
  if (pattern.test(readFileSync(path, "utf8"))) {
    console.error("Possível segredo em", path);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(paths.length, "arquivos verificados por padrões locais.");
