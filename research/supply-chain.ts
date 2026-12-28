import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

type Lock = {
  lockfileVersion: number;
  packages: Record<string, { resolved?: string; integrity?: string; link?: boolean }>;
};
export function inspectLock(lock: Lock) {
  if (lock.lockfileVersion !== 3 || !lock.packages?.[""]) throw Error("Lockfile incompatível.");
  let count = 0;
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path) continue;
    if (!path.startsWith("node_modules/") || entry.link || !entry.resolved || !entry.integrity)
      throw Error(`Dependência sem origem fixada: ${path}`);
    const url = new URL(entry.resolved);
    const hash = entry.integrity.slice("sha512-".length);
    const bytes = Buffer.from(hash, "base64");
    if (
      url.protocol !== "https:" ||
      url.hostname !== "registry.npmjs.org" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !entry.integrity.startsWith("sha512-") ||
      bytes.length !== 64 ||
      bytes.toString("base64") !== hash
    )
      throw Error(`Origem ou integridade inválida: ${path}`);
    count++;
  }
  return count;
}
if (import.meta.main) {
  for (const file of ["package-lock.json", "apps/lab/mls/package-lock.json"]) {
    const text = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
    const count = inspectLock(JSON.parse(text));
    const sha256 = createHash("sha256").update(text).digest("hex");
    console.log(JSON.stringify({ file, count, sha256 }));
  }
}
