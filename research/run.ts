import { cpus, release, platform, totalmem } from "node:os";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { run, csv } from "../apps/lab/experiment.ts";
const cpu = process.cpuUsage();
const start = performance.now();
const before = process.memoryUsage().rss;
const data = await run(100, 15);
const environment = {
  elapsedMs: performance.now() - start,
  cpuUs: process.cpuUsage(cpu),
  rssBefore: before,
  rssAfter: process.memoryUsage().rss,
  os: `${platform()} ${release()}`,
  arch: process.arch,
  cpu: cpus()[0].model,
  threads: cpus().length,
  ram: totalmem(),
  runtime: process.version,
  dependencies: JSON.parse(readFileSync("package.json", "utf8")).dependencies,
};
const dir = `research/results/${data.started.replace(/[:.]/g, "-")}`;
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/report.json`, JSON.stringify({ environment, ...data }, null, 2));
writeFileSync(`${dir}/samples.csv`, csv(data.rows));
console.log(dir, environment, data.payloadBytes);
console.table(
  data.summary.map((s) => ({ name: s.algorithm, bytes: s.encBytes, ...s.times.setupMs })),
);
