// Custo do envelope v3 comparado ao HPKE v1, com o mesmo texto sintético e ordem alternada.
// Uso: node research/relation.ts <arquivo novo>
import { cpus, platform, release } from "node:os";
import { writeFileSync } from "node:fs";
import { bytes, generate, open, seal } from "../packages/crypto.ts";
import { generateParty, inbox, openFrom, sealTo } from "../packages/relay.ts";
import { version } from "../packages/version.ts";
const samples = 120;
const warmup = 15;
const sizes = [32, 1024, 4096];
const summary = (values: number[]) => {
  const v = values.toSorted((a, b) => a - b);
  const at = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return { p50: at(0.5), p95: at(0.95), min: v[0], max: v[v.length - 1] };
};
const a = await generate("ana"),
  b = await generate("bia"),
  ka = await generateParty(),
  kb = await generateParty(),
  { box } = inbox();
const rows = [];
for (const size of sizes) {
  const text = "x".repeat(size);
  const profiles = {
    "HPKE v1": {
      seal: () => seal(a, b.device, text),
      open: (e: unknown) => open(b, a.device, e as Awaited<ReturnType<typeof seal>>),
    },
    "Relação v3": {
      seal: () => sealTo(ka, kb.party, box, { id: crypto.randomUUID(), type: "text", text }),
      open: (e: unknown) => openFrom(kb, box, e, ka.party),
    },
  };
  const names = Object.keys(profiles) as (keyof typeof profiles)[];
  const found = Object.fromEntries(
    names.map((n) => [n, { seal: [] as number[], open: [] as number[], wire: 0 }]),
  );
  for (let i = 0; i < samples + warmup; i++)
    for (const name of i % 2 ? names : names.toReversed()) {
      const t0 = performance.now();
      const e = await profiles[name].seal();
      const t1 = performance.now();
      await profiles[name].open(e);
      const t2 = performance.now();
      if (i < warmup) continue;
      found[name].seal.push(t1 - t0);
      found[name].open.push(t2 - t1);
      found[name].wire = bytes(JSON.stringify(e)).length;
    }
  for (const name of names)
    rows.push({
      profile: name,
      size,
      wireBytes: found[name].wire,
      sealMs: summary(found[name].seal),
      openMs: summary(found[name].open),
    });
}
const report = {
  app: version,
  date: new Date().toISOString(),
  environment: {
    runtime: process.version,
    os: `${platform()} ${release()}`,
    cpu: cpus()[0].model,
  },
  samples,
  warmup,
  rows,
};
writeFileSync(process.argv[2], `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
console.table(
  rows.map((r) => ({
    perfil: r.profile,
    texto: r.size,
    bytes: r.wireBytes,
    selar: r.sealMs.p50.toFixed(2),
    selar95: r.sealMs.p95.toFixed(2),
    abrir: r.openMs.p50.toFixed(2),
    abrir95: r.openMs.p95.toFixed(2),
  })),
);
