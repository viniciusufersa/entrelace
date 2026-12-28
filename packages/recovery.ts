import { bytes, decode, encode } from "./crypto.ts";
const prefix = "r1.";
// RFC 8410. Cabeçalho PKCS#8 fixo de uma semente Ed25519.
const header = decode("MC4CAQAwBQYDK2VwBCIEIA==");
const url = (s: string) => s.replaceAll("+", "-").replaceAll("/", "_").replace(/=$/, "");
export function freshCode() {
  return prefix + url(encode(crypto.getRandomValues(new Uint8Array(32)).buffer));
}
// RFC 5869. O servidor recebe apenas auth. O código e a chave de assinatura ficam no cliente.
export async function recoveryKeys(code: string) {
  if (!code.startsWith(prefix)) return { auth: code, sign: null, anchor: null };
  const raw = code.slice(prefix.length);
  if (!/^[\w-]{43}$/.test(raw)) throw Error("Código de recuperação inválido.");
  const ikm = decode(`${raw.replaceAll("-", "+").replaceAll("_", "/")}=`);
  const base = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const derive = (label: string) =>
    crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt: bytes("entrelace/1/recovery"), info: bytes(label) },
      base,
      256,
    );
  const pkcs8 = Uint8Array.of(...header, ...new Uint8Array(await derive("continuity")));
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, "Ed25519", true, ["sign"]);
  const { x } = await crypto.subtle.exportKey("jwk", key);
  if (!x) throw Error("Chave de recuperação indisponível.");
  return {
    auth: encode(await derive("authentication")),
    sign: encode(pkcs8.buffer),
    anchor: `${x.replaceAll("-", "+").replaceAll("_", "/")}=`,
  };
}
