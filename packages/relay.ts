import { Aes256Gcm, CipherSuite, HkdfSha256 } from "@hpke/core";
import { XWing } from "@hpke/hybridkem-x-wing";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { z } from "zod";
import { binary, pseudonym } from "./schema.ts";
import { bytes, decode, encode, generate, signWith, verifyWith } from "./crypto.ts";
// Perfil v3. Especificação em docs/protocolos/envelope-v3.md. Experimental e sem revisão independente.
const suite = new CipherSuite({ kem: new XWing(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });
const info = bytes("entrelace/3/hpke-xwing-sha256-aes256gcm");
const context = bytes("entrelace/3/sign");
export const buckets = [8192, 16384] as const;
const tag = 16;
const classical = 64;
const postQuantum = 3309;
const head = 4 + classical + postQuantum;
const token = z.string().regex(/^[\w-]{43}$/);
export const party = z.strictObject({ kem: binary(1216), verify: binary(32), pq: binary(1952) });
export type Party = z.infer<typeof party>;
export const grant = z.strictObject({ box: token, write: token });
export type Grant = z.infer<typeof grant>;
export type Inbox = Grant & { read: string; made?: boolean };
export type PartyKeys = { party: Party; secret: string; sign: string; seed: string };
const sealedBody = z.base64().refine((x) => {
  const raw = atob(x);
  return buckets.some((n) => raw.length === n + tag) && btoa(raw) === x;
});
export const sealed = z.strictObject({ v: z.literal(3), enc: binary(1120), body: sealedBody });
export type Sealed = z.infer<typeof sealed>;
const id = z.uuidv4();
export const content = z.discriminatedUnion("type", [
  z.strictObject({ id, type: z.literal("request"), party, reply: grant, alias: pseudonym }),
  z.strictObject({
    id,
    type: z.literal("accept"),
    request: id,
    reply: grant,
    alias: pseudonym,
  }),
  z.strictObject({
    id,
    type: z.literal("text"),
    text: z.string().min(1),
    n: z.int().positive().optional(),
  }),
  z.strictObject({ id, type: z.literal("rotate"), party, reply: grant }),
  z.strictObject({ id, type: z.literal("close") }),
]);
export type Content = z.infer<typeof content>;
const work = z.strictObject({ challenge: z.string().max(120), nonce: z.int().nonnegative() });
export const operation = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("create"),
    box: token,
    read: token,
    write: token,
    bundle: party.nullable(),
    work,
  }),
  z.strictObject({ op: z.literal("bundle"), ...grant.shape }),
  z.strictObject({ op: z.literal("put"), ...grant.shape, data: sealed }),
  z.strictObject({
    op: z.literal("take"),
    box: token,
    read: token,
    seen: z.int().nonnegative(),
  }),
  z.strictObject({ op: z.literal("drop"), box: token, read: token }),
]);
export type Operation = z.infer<typeof operation>;
export const parcels = z.strictObject({
  items: z.array(z.strictObject({ seq: z.int().positive(), data: sealed })).max(20),
});
const pack = (...parts: unknown[]) => bytes(JSON.stringify(parts));
const url = (raw: Uint8Array<ArrayBuffer>) =>
  encode(raw.buffer).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const random = () => url(crypto.getRandomValues(new Uint8Array(32)));
export const inbox = (): Inbox => ({ box: random(), read: random(), write: random() });
export async function pinOf(p: Party) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    pack("entrelace/3/party", p.kem, p.verify, p.pq),
  );
  return encode(digest);
}
export async function generateParty(): Promise<PartyKeys> {
  const base = await generate("relacao");
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const { publicKey } = ml_dsa65.keygen(seed);
  return {
    party: {
      kem: base.device.kem,
      verify: base.device.verify,
      pq: encode(publicKey.slice().buffer),
    },
    secret: base.secret,
    sign: base.sign,
    seed: encode(seed.buffer),
  };
}
const prefix = "r3.";
const bare = (value: string) => decode(value.replaceAll("-", "+").replaceAll("_", "/"));
export function invitation(target: Grant, pin: string) {
  return prefix + url(Uint8Array.of(...bare(target.box), ...bare(target.write), ...decode(pin)));
}
export function readInvitation(code: string) {
  if (!/^r3\.[\w-]{128}$/.test(code)) throw Error("Convite independente inválido.");
  const raw = bare(code.slice(prefix.length));
  return {
    target: { box: url(raw.slice(0, 32)), write: url(raw.slice(32, 64)) },
    pin: encode(raw.slice(64).buffer),
  };
}
const aad = (box: string) => pack(3, box);
// Vincula caixa, destinatário, remetente e encapsulamento. Impede reencaminhar a outra pessoa.
const signed = (box: string, to: string, from: string, enc: string, body: string) =>
  pack("entrelace/3/sign", box, to, from, enc, body);
export async function sealTo(
  keys: PartyKeys,
  peer: Party,
  box: string,
  value: Content,
): Promise<Sealed> {
  const text = JSON.stringify(content.parse(value));
  const body = bytes(text);
  const size = buckets.find((n) => n >= head + body.length);
  if (!size) throw Error("Mensagem longa demais para o perfil independente.");
  const ctx = await suite.createSenderContext({
    recipientPublicKey: await suite.kem.deserializePublicKey(decode(peer.kem).buffer),
    info,
  });
  const enc = encode(ctx.enc);
  const data = signed(box, await pinOf(peer), await pinOf(keys.party), enc, text);
  const plain = new Uint8Array(size);
  new DataView(plain.buffer).setUint32(0, body.length);
  plain.set(decode(await signWith(keys.sign, data)), 4);
  const { secretKey } = ml_dsa65.keygen(decode(keys.seed));
  plain.set(ml_dsa65.sign(data, secretKey, { context }), 4 + classical);
  secretKey.fill(0);
  plain.set(body, head);
  return sealed.parse({ v: 3, enc, body: encode(await ctx.seal(plain, aad(box))) });
}
// expected ausente só é aceito para um pedido, que traz a própria identidade.
export async function openFrom(
  keys: PartyKeys,
  box: string,
  raw: unknown,
  expected?: Party,
): Promise<Content> {
  const e = sealed.parse(raw);
  const ctx = await suite.createRecipientContext({
    recipientKey: await suite.kem.deserializePrivateKey(decode(keys.secret).buffer),
    info,
    enc: decode(e.enc),
  });
  const plain = new Uint8Array(await ctx.open(decode(e.body), aad(box)));
  const length = new DataView(plain.buffer).getUint32(0);
  if (length > plain.length - head || plain.subarray(head + length).some((b) => b))
    throw Error("Preenchimento inválido.");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    plain.subarray(head, head + length),
  );
  const value = content.parse(JSON.parse(text));
  const sender = expected ?? (value.type === "request" ? value.party : undefined);
  if (!sender) throw Error("Remetente desconhecido.");
  const data = signed(box, await pinOf(keys.party), await pinOf(sender), e.enc, text);
  const ed = encode(plain.slice(4, 4 + classical).buffer);
  const pq = plain.slice(4 + classical, head);
  // As duas assinaturas são obrigatórias. Não há aceitação parcial.
  if (
    !(await verifyWith(sender.verify, data, ed)) ||
    !ml_dsa65.verify(pq, data, decode(sender.pq), { context })
  )
    throw Error("Assinatura inválida.");
  return value;
}
