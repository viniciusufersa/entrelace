import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { enough } from "../../packages/work.ts";
const minute = 60000;
// Ao esgotar o espaço, novas entradas são recusadas.
export const maxTracked = 20000;
type Bucket = { left: number; at: number; period: number; max: number };
const buckets = new Map<string, Bucket>();
// A admissão por endereço tem orçamento próprio, separado das cotas de ações.
const ingress = new Map<string, Bucket>();
const reclaimInterval = 1000;
let lastReclaim = -Infinity;
// A remoção só é segura quando a cota já foi integralmente reposta.
function full(b: Bucket, now: number) {
  return (Math.max(0, now - b.at) * b.max) / b.period >= b.max - b.left;
}
function reclaim(now: number) {
  if (now >= lastReclaim && now - lastReclaim < reclaimInterval) return;
  lastReclaim = now;
  sweep();
}
// Reposição contínua. Evita rajadas dobradas na virada de uma janela fixa.
export function take(key: string, max: number, period = minute) {
  return consume(buckets, key, max, period);
}
export function takeIngress(key: string, max: number) {
  return consume(ingress, key, max, minute);
}
function consume(map: Map<string, Bucket>, key: string, max: number, period: number) {
  const now = Date.now();
  if (!map.has(key) && map.size >= maxTracked) {
    reclaim(now);
    if (map.size >= maxTracked) return false;
  }
  const b = map.get(key) ?? { left: max, at: now, period, max };
  if (b.max !== max || b.period !== period) return false;
  b.left = Math.min(max, b.left + (Math.max(0, now - b.at) * max) / period);
  b.at = Math.max(b.at, now);
  map.set(key, b);
  if (b.left < 1) return false;
  b.left--;
  return true;
}
type Failures = { count: number; until: number };
const failures = new Map<string, Failures>();
const tolerated = 8;
const pause = 15 * minute;
const subject = (access: string, address: string) =>
  createHash("sha256")
    .update(JSON.stringify([access, address]))
    .digest("base64");
export function paused(access: string, address: string) {
  if (failures.size >= maxTracked) reclaim(Date.now());
  const f = failures.get(subject(access, address));
  if (!f && failures.size >= maxTracked) return true;
  return !!f && f.count >= tolerated && f.until > Date.now();
}
export function record(access: string, address: string, ok: boolean) {
  const key = subject(access, address);
  if (ok) {
    failures.delete(key);
    return true;
  }
  if (failures.size >= maxTracked) reclaim(Date.now());
  const prior = failures.get(key);
  if (!prior && failures.size >= maxTracked) return false;
  const count = prior && prior.until > Date.now() ? prior.count + 1 : 1;
  failures.set(key, { count, until: Date.now() + pause });
  return true;
}
const secret = randomBytes(32);
const spent = new Map<string, number>();
const seal = (value: string) => createHmac("sha256", secret).update(value).digest("base64url");
export function challenge() {
  const value = `${randomBytes(16).toString("base64url")}.${Date.now() + 10 * minute}`;
  return `${value}.${seal(value)}`;
}
export function redeem(proof: { challenge: string; nonce: number }) {
  if (spent.size >= maxTracked) reclaim(Date.now());
  if (spent.size >= maxTracked) return false;
  const [id, until, tag] = proof.challenge.split(".");
  const expected = Buffer.from(seal(`${id}.${until}`));
  const given = Buffer.from(tag ?? "");
  if (
    given.length !== expected.length ||
    !timingSafeEqual(given, expected) ||
    Number(until) <= Date.now() ||
    spent.has(id) ||
    !enough(createHash("sha256").update(`${proof.challenge}.${proof.nonce}`).digest())
  )
    return false;
  spent.set(id, Number(until));
  return true;
}
export function sweep() {
  const now = Date.now();
  for (const map of [buckets, ingress])
    for (const [key, b] of map) if (full(b, now)) map.delete(key);
  for (const [key, f] of failures) if (f.until <= now) failures.delete(key);
  for (const [key, until] of spent) if (until <= now) spent.delete(key);
}
