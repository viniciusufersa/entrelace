import { CipherSuite, Aes256Gcm, HkdfSha256 } from "@hpke/core";
import { XWing } from "@hpke/hybridkem-x-wing";
import { envelope, type Identity, type Envelope } from "./schema.ts";
import { version } from "./version.ts";
const suite = new CipherSuite({ kem: new XWing(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });
const signature = "Ed25519";
const subtle = crypto.subtle;
export const bytes = (s: string) => new TextEncoder().encode(s);
export function encode(b: ArrayBuffer) {
  const data = new Uint8Array(b);
  let s = "";
  const block = 8192;
  for (let i = 0; i < data.length; i += block)
    s += String.fromCharCode(...data.subarray(i, i + block));
  return btoa(s);
}
export const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const pack = (...parts: unknown[]) => bytes(JSON.stringify(parts));
const bindingInfo = bytes("entrelace/2/mls-key-distribution");
const info = bytes("entrelace/1/hpke-xwing-sha256-aes256gcm");
export function composition(p: {
  bytes: number;
  encBytes: number;
  bodyBytes: number;
  signature: string;
  v: number;
  aead: number;
  kem: number;
  kdf: number;
}) {
  if (
    p.v !== 1 ||
    p.aead !== 2 ||
    p.kem !== 0x647a ||
    p.kdf !== 1 ||
    p.signature !== "Ed25519" ||
    p.encBytes !== 1120 ||
    p.bodyBytes < 17 ||
    p.bodyBytes > 4112
  )
    return null;
  const tag = 16,
    signatureBytes = 64;
  const parts = [p.encBytes, p.bodyBytes, signatureBytes];
  const binary = parts.reduce((sum, v) => sum + v, 0);
  const base64 = parts.reduce((sum, v) => sum + 4 * Math.ceil(v / 3), 0);
  const metadata = p.bytes - base64;
  if (!Number.isSafeInteger(metadata) || metadata <= 0) return null;
  return {
    enc: p.encBytes,
    cipher: p.bodyBytes - tag,
    tag,
    signatureBytes,
    binary,
    base64,
    expansion: base64 - binary,
    metadata,
  };
}
export function evidence(e: Envelope, direction: "sent" | "opened") {
  return {
    app: version,
    v: e.v,
    kem: suite.kem.id,
    kdf: suite.kdf.id,
    aead: suite.aead.id,
    signature,
    peerHash: direction === "sent" ? e.recipient : e.sender,
    bytes: bytes(JSON.stringify(e)).byteLength,
    encBytes: decode(e.enc).length,
    bodyBytes: decode(e.body).length,
    direction,
  };
}
export function repeated(seen: readonly string[], e: Envelope) {
  return seen.includes(e.id) || seen.includes(`${e.sender}.${e.id}`);
}
export async function fingerprint(d: Identity) {
  return encode(
    await subtle.digest("SHA-256", pack("entrelace/1/device", d.name, d.kem, d.verify)),
  );
}
export async function signWith(pkcs8: string, data: Uint8Array<ArrayBuffer>) {
  const key = await subtle.importKey("pkcs8", decode(pkcs8), signature, false, ["sign"]);
  return encode(await subtle.sign(signature, key, data));
}
export async function verifyWith(raw: string, data: Uint8Array<ArrayBuffer>, sig: string) {
  const key = await subtle.importKey("raw", decode(raw), signature, false, ["verify"]);
  return subtle.verify(signature, key, decode(sig), data);
}
export async function generate(name: string) {
  const kem = await suite.kem.generateKeyPair();
  const pair = (await subtle.generateKey(signature, true, ["sign", "verify"])) as CryptoKeyPair;
  return {
    device: {
      name,
      kem: encode(await suite.kem.serializePublicKey(kem.publicKey)),
      verify: encode(await subtle.exportKey("raw", pair.publicKey)),
    },
    secret: encode(await suite.kem.serializePrivateKey(kem.privateKey)),
    sign: encode(await subtle.exportKey("pkcs8", pair.privateKey)),
  };
}
export type Keys = Awaited<ReturnType<typeof generate>>;
type Header = Omit<Envelope, "enc" | "body" | "sig">;
function aad(h: Header) {
  return pack(h.v, h.id, h.from, h.to, h.sender, h.recipient);
}
function signed(e: Omit<Envelope, "sig">) {
  return pack("entrelace/1/sign", encode(aad(e).buffer), e.enc, e.body);
}
export async function seal(
  keys: Keys,
  peer: Identity,
  text: string,
  purpose: "chat" | "mls" = "chat",
): Promise<Envelope> {
  if (!text.trim() || bytes(text).length > 4096) throw Error("Use entre 1 e 4096 bytes de texto.");
  const h: Header = {
    v: 1,
    id: crypto.randomUUID(),
    from: keys.device.name,
    to: peer.name,
    sender: await fingerprint(keys.device),
    recipient: await fingerprint(peer),
  };
  const recipientPublicKey = await suite.kem.deserializePublicKey(decode(peer.kem).buffer);
  const ctx = await suite.createSenderContext({
    recipientPublicKey,
    info: purpose === "mls" ? bindingInfo : info,
  });
  const e = { ...h, enc: encode(ctx.enc), body: encode(await ctx.seal(bytes(text), aad(h))) };
  return envelope.parse({ ...e, sig: await signWith(keys.sign, signed(e)) });
}
export async function authentic(e: Envelope, peer: Identity) {
  if (e.from !== peer.name || e.sender !== (await fingerprint(peer))) return false;
  return verifyWith(peer.verify, signed(e), e.sig);
}
export async function open(
  keys: Keys,
  peer: Identity,
  raw: Envelope,
  purpose: "chat" | "mls" = "chat",
) {
  const e = envelope.parse(raw);
  if (
    e.to !== keys.device.name ||
    e.recipient !== (await fingerprint(keys.device)) ||
    !(await authentic(e, peer))
  )
    throw Error("Envelope inválido.");
  const recipientKey = await suite.kem.deserializePrivateKey(decode(keys.secret).buffer);
  const ctx = await suite.createRecipientContext({
    recipientKey,
    info: purpose === "mls" ? bindingInfo : info,
    enc: decode(e.enc),
  });
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    await ctx.open(decode(e.body), aad(e)),
  );
  if (!text.trim()) throw Error("Mensagem vazia.");
  return text;
}
