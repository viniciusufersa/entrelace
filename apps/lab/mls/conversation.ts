import { version } from "../../../packages/version.ts";
import { ValidationError } from "ts-mls";
import { generate, seal, open, bytes } from "../../../packages/crypto.ts";
import { start, profiles, signatures } from "./session.ts";

const now = () => performance.now();
const label = ["HPKE v1", "MLS Ed25519", "MLS ML-DSA-65"] as const;
function payload(i: number, size: number) {
  return `#${i}`.padEnd(size, ".");
}
function total(values: number[]) {
  return values.reduce((a, b) => a + b, 0);
}
function costs(
  name: string,
  size: number,
  latency: number[],
  wire: number[],
  initBytes: number,
  renewBytes: number,
) {
  const count = wire.length;
  const allBytes = initBytes + total(wire) + renewBytes;
  return {
    name,
    count,
    size,
    latency,
    wire,
    initBytes,
    renewBytes,
    firstBytes: initBytes + wire[0],
    allBytes,
    extraBytes: allBytes - size * count,
    meanBytes: allBytes / count,
    firstMs: latency[0],
    nextMs: total(latency.slice(1)) / (count - 1),
  };
}
async function independent(count: number, size: number) {
  const begin = now();
  const people = [await generate("ana"), await generate("bia")];
  const setupMs = now() - begin;
  const latency = [],
    wire = [];
  for (let i = 0; i < count; i++) {
    const from = people[i % 2],
      to = people[1 - (i % 2)];
    const text = payload(i, size);
    const t = now();
    const e = await seal(from, to.device, text);
    const json = JSON.stringify(e);
    const opened = await open(to, from.device, JSON.parse(json));
    latency.push(now() - t);
    if (opened !== text) throw Error("Falha HPKE.");
    wire.push(bytes(json).length);
  }
  return { ...costs(label[0], size, latency, wire, 0, 0), setupMs, renewMs: 0 };
}
async function conversation(profile: (typeof profiles)[number], count: number, size: number) {
  const session = await start(profile);
  const latency = [],
    wire = [];
  const { packageBytes, welcomeBytes } = session.setup;
  let renewBytes = 0,
    renewMs = 0;
  const checkpoint = session.checkpoint();
  try {
    for (let i = 0; i < count; i++) {
      if (i === Math.floor(count / 2)) {
        const update = now();
        renewBytes = await session.renew(1);
        renewMs = now() - update;
      }
      const msg = bytes(payload(i, size));
      const t = now();
      const data = await session.send(i % 2, msg);
      const result = await session.receive(1 - (i % 2), data);
      latency.push(now() - t);
      if (result.length !== size || !msg.every((v, k) => result[k] === v))
        throw Error("Falha MLS.");
      wire.push(data.length);
    }
    return {
      ...costs(
        profile === profiles[0] ? label[1] : label[2],
        size,
        latency,
        wire,
        packageBytes + welcomeBytes,
        renewBytes,
      ),
      ...session.setup,
      ...checkpoint,
      renewMs,
      epoch: session.epoch(),
      signature: await signatures(profile, bytes(payload(0, size))),
    };
  } finally {
    session.close();
  }
}
export async function compare(count: number, size: number, rotation = 0) {
  if (
    !Number.isInteger(count) ||
    !Number.isInteger(size) ||
    count < 2 ||
    count > 64 ||
    size < 16 ||
    size > 4096
  )
    throw Error("Parâmetros inválidos.");
  const operations = [
    () => independent(count, size),
    () => conversation(profiles[0], count, size),
    () => conversation(profiles[1], count, size),
  ];
  const rows: (
    | Awaited<ReturnType<typeof independent>>
    | Awaited<ReturnType<typeof conversation>>
  )[] = [];
  for (let i = 0; i < operations.length; i++) rows.push(await operations[(i + rotation) % 3]());
  return rows;
}
export async function exercise() {
  const s = await start(profiles[1]);
  try {
    const original = s.epoch();
    const one = await s.send(0, bytes("1"));
    const two = await s.send(0, bytes("2"));
    const reply = await s.send(1, bytes("3"));
    const read = async (i: number, m: Uint8Array) =>
      new TextDecoder().decode(await s.receive(i, m));
    const order = [await read(1, two)];
    const delayed = s.retentionReport()[1];
    order.push(await read(1, one), await read(0, reply));
    const delivered = s.retentionReport()[1];
    if (order.join("") !== "213") throw Error("Ordem incorreta.");
    let replayRejected = false;
    try {
      await s.receive(1, one);
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      replayRejected = true;
    }
    const codec = s.checkpoint();
    const renewal = await s.renew(1);
    const post = await read(0, await s.send(1, bytes("4")));
    if (post !== "4") throw Error("Falha após Commit.");
    return {
      sessionId: s.setup.sessionId,
      suite: s.setup.suite,
      original,
      epoch: s.epoch(),
      order,
      replayRejected,
      retention: { delayed, delivered, renewed: s.retentionReport()[1] },
      renewal,
      post,
      codec,
    };
  } finally {
    s.close();
  }
}
export async function series(
  count: number,
  size: number,
  samples = 3,
  progress?: (done: number, total: number) => void,
) {
  if (!Number.isInteger(samples) || samples < 1 || samples > 12)
    throw Error("Amostragem inválida.");
  const started = new Date().toISOString();
  const rows: (Awaited<ReturnType<typeof compare>>[number] & { index: number })[] = [];
  for (let i = 0; i <= samples; i++) {
    const data = await compare(count, size, i);
    if (i > 0) for (const row of data) rows.push({ ...row, index: i });
    progress?.(i + 1, samples + 1);
  }
  return {
    started,
    app: version,
    protocol: "Entrelace v1 / MLS 1.0",
    method: "conversa-1",
    samples,
    warmup: 1,
    count,
    size,
    rows,
  };
}
export type Series = Awaited<ReturnType<typeof series>>;
export type Exercise = Awaited<ReturnType<typeof exercise>>;
export function conversationCsv(data: Series) {
  const lines = [
    "index,profile,size,message,setupMs,initBytes,latencyMs,wireBytes,renewMs,renewBytes,totalBytes",
  ];
  for (const r of data.rows) {
    let sum = r.initBytes;
    for (const [i, length] of r.wire.entries()) {
      const update = i === Math.floor(r.count / 2);
      sum += length + (update ? r.renewBytes : 0);
      lines.push(
        [
          r.index,
          r.name,
          r.size,
          i + 1,
          i === 0 ? r.setupMs : 0,
          i === 0 ? r.initBytes : 0,
          r.latency[i],
          length,
          update ? r.renewMs : 0,
          update ? r.renewBytes : 0,
          sum,
        ].join(","),
      );
    }
  }
  return lines.join("\n");
}
