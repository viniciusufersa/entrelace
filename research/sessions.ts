import { cpus, platform, totalmem, release } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { series, exercise, conversationCsv } from "../apps/lab/mls/conversation.ts";
import { stats } from "../apps/lab/experiment.ts";
const dir = `research/results/${new Date().toISOString().replace(/[:.]/g, "-")}`;
mkdirSync(dir, { recursive: true });
const environment = {
  os: `${platform()} ${release()}`,
  cpu: cpus()[0].model,
  threads: cpus().length,
  ram: totalmem(),
  runtime: process.version,
  versions: [".", "apps/lab/mls"].map(
    (p) => JSON.parse(readFileSync(`${p}/package.json`, "utf8")).dependencies,
  ),
};
const controls = await exercise();
console.log(dir);
for (const [count, size] of [
  [4, 64],
  [24, 64],
  [24, 1024],
]) {
  const t = performance.now(),
    cpu = process.cpuUsage(),
    rss = process.memoryUsage().rss;
  const data = await series(count, size, 6);
  const resources = {
    elapsedMs: performance.now() - t,
    cpu: process.cpuUsage(cpu),
    rssBefore: rss,
    rssAfter: process.memoryUsage().rss,
  };
  const summary = Array.from(new Set(data.rows.map((r) => r.name)), (name) => {
    const group = data.rows.filter((r) => r.name === name);
    const median = (f: (r: (typeof group)[number]) => number) => stats(group.map(f)).median;
    return {
      name,
      setupMs: median((r) => r.setupMs),
      firstMs: median((r) => r.firstMs),
      nextMs: median((r) => r.nextMs),
      renewMs: median((r) => r.renewMs),
      initBytes: median((r) => r.initBytes),
      firstBytes: median((r) => r.firstBytes),
      totalBytes: median((r) => r.allBytes),
      meanBytes: median((r) => r.meanBytes),
    };
  });
  const file = `${dir}/session-${count}-${size}`;
  writeFileSync(
    `${file}.json`,
    JSON.stringify({ environment, resources, controls, summary, ...data }, null, 2),
  );
  writeFileSync(`${file}.csv`, conversationCsv(data));
  console.table(summary);
}
