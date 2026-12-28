import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
export const token = () => randomBytes(32).toString("base64");
export const hash = (s: string) => createHash("sha256").update(s).digest("base64");
export function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
export async function matches(password: string, salt: string, digest: string) {
  return timingSafeEqual(await derive(password, salt), Buffer.from(digest, "base64"));
}
