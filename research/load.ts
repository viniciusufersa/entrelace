// Latência do servidor local com banco preenchido. Um cliente, dentro do limite por endereço.
// Uso: node research/load.ts <arquivo novo>
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { generateParty, inbox, sealTo } from "../packages/relay.ts";
import { version } from "../packages/version.ts";
const boxes = 1000;
const parcels = 10;
const requests = 300;
const path = join(mkdtempSync(join(tmpdir(), "load-")), "test.sqlite");
process.env.DB_PATH = path;
const store = await import("../apps/server/store.ts");
const me = await generateParty(),
  peer = await generateParty();
const list = Array.from({ length: boxes }, inbox);
const data = await sealTo(me, peer.party, list[0].box, {
  id: crypto.randomUUID(),
  type: "text",
  text: "x".repeat(200),
});
const work = { challenge: "-", nonce: 0 };
const begin = performance.now();
for (const { box, read, write } of list) {
  store.boxes.handle({ op: "create", box, read, write, bundle: null, work });
  for (let i = 0; i < parcels; i++) store.boxes.handle({ op: "put", box, write, data });
}
const fillMs = performance.now() - begin;
const port = "4300";
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["apps/server/main.ts"], {
  env: { ...process.env, PORT: port },
  stdio: ["ignore", "pipe", "ignore"],
});
await once(child.stdout, "data");
const times: Record<string, number[]> = { put: [], take: [] };
try {
  for (let i = 0; i < requests; i++) {
    const { box, read, write } = list[(i * 37) % boxes];
    for (const op of ["put", "take"] as const) {
      const body = op === "put" ? { op, box, write, data } : { op, box, read, seen: 0 };
      const t = performance.now();
      const response = await fetch(`${origin}/relay`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await response.arrayBuffer();
      if (!response.ok) throw Error(`${op} ${response.status}`);
      times[op].push(performance.now() - t);
    }
  }
} finally {
  child.kill();
}
const at = (values: number[], p: number) =>
  values.toSorted((a, b) => a - b)[Math.floor(p * values.length)];
const report = {
  app: version,
  date: new Date().toISOString(),
  environment: { runtime: process.version, cpu: cpus()[0].model },
  boxes,
  parcels: boxes * parcels,
  databaseBytes: statSync(path).size + statSync(`${path}-wal`).size,
  directWritesPerSecond: Math.round((boxes * (parcels + 1)) / (fillMs / 1000)),
  requests,
  http: Object.fromEntries(
    Object.entries(times).map(([op, v]) => [op, { p50: at(v, 0.5), p95: at(v, 0.95) }]),
  ),
};
writeFileSync(process.argv[2], `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
console.log(report);
