// Inventário CycloneDX das duas árvores, sem campos que mudam a cada execução.
// Uso: node research/sbom.mjs <pasta>
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
for (const [name, cwd] of [
  ["sbom.json", "."],
  ["sbom-mls.json", "apps/lab/mls"],
]) {
  const result = spawnSync("npm sbom --sbom-format cyclonedx --package-lock-only", {
    cwd,
    shell: true,
    encoding: "utf8",
  });
  if (result.status) throw Error(result.stderr);
  const sbom = JSON.parse(result.stdout);
  delete sbom.serialNumber;
  delete sbom.metadata.timestamp;
  writeFileSync(join(process.argv[2], name), `${JSON.stringify(sbom, null, 2)}\n`);
  console.log(name, sbom.components.length, "componentes");
}
