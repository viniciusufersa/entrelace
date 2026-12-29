// Processo isolado para ensaiar saturação e passagem de tempo sem expor controles no servidor.
import { maxTracked, paused, record, sweep, take, takeIngress } from "../apps/server/limits.ts";

const realNow = Date.now.bind(Date);
let offset = 0;
Date.now = () => realNow() + offset;
await import("../apps/server/main.ts");

process.on("message", (message: { op: string; access: string; ms?: number }) => {
  let result: unknown = null;
  const address = "127.0.0.1";
  switch (message.op) {
    case "fill":
      record(message.access, address, false);
      for (let i = 0; i < maxTracked; i++) record(`noise-${i}`, address, false);
      for (let i = 0; i < 5; i++) take("report/synthetic", 5, 86400000);
      for (let i = 0; i < maxTracked; i++) take(`load-${i}`, 2);
      result = { paused: paused("fresh", address), admitted: take("fresh", 2) };
      break;
    case "refill":
      result = record("replacement", address, false);
      break;
    case "feed-buckets":
      offset += 30000;
      takeIngress(`${address}/true`, 20);
      takeIngress(`${address}/false`, 900);
      take(`signup/${address}`, 10);
      for (let i = 0; i < maxTracked; i++) take(`load-${i}`, 2);
      sweep();
      result = {
        admitted: take(`fresh-${offset}`, 2),
        quota: take("report/synthetic", 5, 86400000),
      };
      break;
    case "feed-failures":
      offset += 10 * 60000;
      for (let i = 0; i < maxTracked; i++) record(`noise-${i}`, address, false);
      record("replacement", address, false);
      sweep();
      result = { paused: paused(message.access, address) };
      break;
    case "advance":
      offset += message.ms ?? 0;
      sweep();
      result = { paused: paused(message.access, address), admitted: take("fresh", 2) };
      break;
    case "quota":
      result = Array.from({ length: 6 }, () => take("report/synthetic", 5, 86400000));
      break;
    default:
      throw Error("Operação de ensaio inválida.");
  }
  process.send?.({ result });
});
