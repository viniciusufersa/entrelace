import { z } from "zod";
import { binary, handle, type Identity } from "./schema.ts";
import { bytes, encode, fingerprint, signWith, verifyWith, type Keys } from "./crypto.ts";
// Âncora é a chave pública Ed25519 derivada do código de recuperação. Nula em contas anteriores.
const anchor = binary(32).nullable();
export const requestProof = z.strictObject({
  v: z.literal(1),
  id: z.uuidv4(),
  target: binary(32),
  anchor,
  sig: binary(64),
});
export const acceptProof = z.strictObject({ v: z.literal(1), anchor, sig: binary(64) });
export const continuity = z.strictObject({
  v: z.literal(1),
  from: binary(32),
  to: binary(32),
  next: binary(32),
  sig: binary(64),
});
type RequestProof = z.infer<typeof requestProof>;
type AcceptProof = z.infer<typeof acceptProof>;
export type Continuity = z.infer<typeof continuity>;
export type Consent = {
  peer: string;
  id: string;
  pin: string;
  anchor: string | null;
  outgoing: boolean;
  request: RequestProof;
  accept: AcceptProof;
};
const tuple = (...parts: unknown[]) => bytes(JSON.stringify(parts));
export async function target(kind: "invite" | "username", value: string) {
  return encode(
    await crypto.subtle.digest("SHA-256", tuple("entrelace/1/consent-target", kind, value)),
  );
}
const requestData = (r: Omit<RequestProof, "sig">, from: string, pin: string) =>
  tuple("entrelace/1/consent-request", r.id, handle.parse(from), pin, r.target, r.anchor);
const acceptData = (
  r: RequestProof,
  a: Omit<AcceptProof, "sig">,
  requester: [string, string],
  accepter: [string, string],
) => tuple("entrelace/1/consent-accept", r.id, r.sig, ...requester, ...accepter, a.anchor);
const party = async (d: Identity): Promise<[string, string]> => [d.name, await fingerprint(d)];
export async function request(
  keys: Keys,
  subject: string,
  own: string | null,
): Promise<RequestProof> {
  const data = { v: 1 as const, id: crypto.randomUUID(), target: subject, anchor: own };
  const sig = await signWith(keys.sign, requestData(data, ...(await party(keys.device))));
  return { ...data, sig };
}
export async function validRequest(r: RequestProof, requester: Identity) {
  return verifyWith(requester.verify, requestData(r, ...(await party(requester))), r.sig);
}
export async function accept(
  keys: Keys,
  requester: Identity,
  r: RequestProof,
  own: string | null,
): Promise<AcceptProof> {
  const data = { v: 1 as const, anchor: own };
  const sig = await signWith(
    keys.sign,
    acceptData(r, data, await party(requester), await party(keys.device)),
  );
  return { ...data, sig };
}
export async function validAccept(
  r: RequestProof,
  a: AcceptProof,
  requester: Identity,
  accepter: Identity,
) {
  return (
    (await validRequest(r, requester)) &&
    verifyWith(
      accepter.verify,
      acceptData(r, a, await party(requester), await party(accepter)),
      a.sig,
    )
  );
}
const continuityData = (route: string, c: Omit<Continuity, "sig">) =>
  tuple("entrelace/1/continuity", route, c.from, c.to, c.next);
export async function extend(
  signing: string,
  route: string,
  from: string,
  to: string,
  next: string,
): Promise<Continuity> {
  const data = { v: 1 as const, from, to, next };
  return { ...data, sig: await signWith(signing, continuityData(route, data)) };
}
// Percorre a cadeia desde a impressão fixada até a identidade atual. Não dispensa novo aceite.
export async function continues(
  route: string,
  records: readonly Continuity[],
  pinned: { pin: string; anchor: string | null },
  current: string,
) {
  let { pin, anchor: key } = pinned;
  if (pin === current) return false;
  // O servidor pode devolver um prefixo anterior ao ponto fixado. A partir
  // dele, cada registro precisa continuar exatamente o registro anterior.
  const start = records.findIndex((record) => record.from === pin);
  if (start < 0) return false;
  const seen = new Set([pin]);
  for (const r of records.slice(start)) {
    if (r.from !== pin || seen.has(r.to)) return false;
    if (!key || !(await verifyWith(key, continuityData(route, r), r.sig))) return false;
    pin = r.to;
    key = r.next;
    seen.add(pin);
  }
  return pin === current && pin !== pinned.pin;
}
