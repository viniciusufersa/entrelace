import { z } from "zod";
import { handle, identity } from "./schema.ts";
import { continuity } from "./consent.ts";
import { bytes, decode, encode, fingerprint } from "./crypto.ts";
const digest = z
  .base64()
  .length(44)
  .refine((v) => atob(v).length === 32 && btoa(atob(v)) === v);
const size = z
  .int()
  .min(1)
  .max(2 ** 30);
export const query = z.strictObject({
  name: handle,
  prior: z
    .int()
    .min(0)
    .max(2 ** 30),
});
const eventSchema = z.strictObject({
  version: size,
  kind: z.enum(["initial", "register", "recover", "revoke"]),
  pin: digest.nullable(),
});
export type IdentityEvent = z.infer<typeof eventSchema>;
export type Checkpoint = { name: string; size: number; root: string };
export const response = z.strictObject({
  device: identity.nullable(),
  event: eventSchema,
  root: digest,
  inclusion: z.array(digest).max(31),
  consistency: z.array(digest).max(31),
  continuity: z.array(continuity).max(20).optional(),
});
function valid(condition: unknown): asserts condition {
  if (!condition) throw Error("Registro de identidade inconsistente. Operação bloqueada.");
}
const hash = async (raw: Uint8Array<ArrayBuffer>) =>
  encode(await crypto.subtle.digest("SHA-256", raw));
export const leaf = (e: IdentityEvent) =>
  hash(Uint8Array.of(0, ...bytes(JSON.stringify([e.version, e.kind, e.pin]))));
const branch = (l: string, r: string) => hash(Uint8Array.of(1, ...decode(l), ...decode(r)));
const split = (n: number) => 2 ** Math.floor(Math.log2(n - 1));
// RFC 9162 §2.1. Caminho de inclusão restrito à folha mais recente.
export async function prove(events: IdentityEvent[], prior: number) {
  const n = events.length;
  valid(Number.isInteger(prior) && prior >= 0 && prior <= n && n > 0);
  const leaves = await Promise.all(events.map(leaf));
  const nodes = new Map<string, string>();
  async function root(i: number, count: number): Promise<string> {
    if (count === 1) return leaves[i];
    const key = `${i}.${count}`,
      cached = nodes.get(key);
    if (cached) return cached;
    const k = split(count);
    const value = await branch(await root(i, k), await root(i + k, count - k));
    nodes.set(key, value);
    return value;
  }
  async function path(i: number, count: number, m: number, full: boolean): Promise<string[]> {
    if (m === count) return full ? [] : [await root(i, count)];
    const k = split(count);
    if (m <= k) return [...(await path(i, k, m, full)), await root(i + k, count - k)];
    return [...(await path(i + k, count - k, m - k, false)), await root(i, k)];
  }
  const inclusion: string[] = [];
  for (let count = n; count > 1; ) {
    const k = split(count);
    inclusion.unshift(await root(n - count, k));
    count -= k;
  }
  return {
    root: await root(0, n),
    event: events[n - 1],
    inclusion,
    consistency: prior ? await path(0, n, prior, true) : [],
  };
}
type Proof = Awaited<ReturnType<typeof prove>>;
export async function verifyProof(p: Proof, previous?: Checkpoint) {
  const n = p.event.version;
  valid(Number.isSafeInteger(n) && n > 0 && n <= 2 ** 30);
  let current = await leaf(p.event),
    count = n;
  for (const left of p.inclusion) {
    valid(count > 1);
    count -= split(count);
    current = await branch(left, current);
  }
  valid(count === 1 && current === p.root);
  let index = 0;
  function take() {
    const value = p.consistency[index++];
    valid(value);
    return value;
  }
  async function rebuild(m: number, total: number, full: boolean): Promise<[string, string]> {
    if (m === total) {
      const h = full ? previous?.root : take();
      valid(h);
      return [h, h];
    }
    const k = split(total);
    if (m <= k) {
      const [before, after] = await rebuild(m, k, full);
      return [before, await branch(after, take())];
    }
    const [before, after] = await rebuild(m - k, total - k, false);
    const left = take();
    return [await branch(left, before), await branch(left, after)];
  }
  if (previous) {
    valid(Number.isSafeInteger(previous.size) && previous.size > 0 && previous.size <= n);
    const [before, after] = await rebuild(previous.size, n, true);
    valid(previous.root === before && p.root === after);
  }
  valid(index === p.consistency.length);
}
export async function verifyRecord(name: string, data: unknown, previous?: Checkpoint) {
  const parsed = response.safeParse(data);
  valid(parsed.success && (!previous || previous.name === name));
  const p = parsed.data;
  valid(
    p.device
      ? p.device.name === name &&
          p.event.kind !== "revoke" &&
          (await fingerprint(p.device)) === p.event.pin
      : p.event.kind === "revoke" && p.event.pin === null,
  );
  valid(
    p.event.version === 1
      ? ["register", "initial", "revoke"].includes(p.event.kind)
      : ["recover", "revoke"].includes(p.event.kind),
  );
  await verifyProof(p, previous);
  return {
    device: p.device,
    continuity: p.continuity ?? [],
    checkpoint: { name, size: p.event.version, root: p.root },
  };
}
