import { bytes } from "./crypto.ts";
// Prova de trabalho no estilo Hashcash. Encarece automação sem identificar a pessoa.
export const difficulty = 15;
export function enough(digest: Uint8Array) {
  let zeros = 0;
  for (const value of digest) {
    zeros += Math.clz32(value) - 24;
    if (value) break;
  }
  return zeros >= difficulty;
}
export async function solve(challenge: string) {
  const block = 256;
  for (let start = 0; ; start += block) {
    const hashes = await Promise.all(
      Array.from({ length: block }, (_, i) =>
        crypto.subtle.digest("SHA-256", bytes(`${challenge}.${start + i}`)),
      ),
    );
    const found = hashes.findIndex((h) => enough(new Uint8Array(h)));
    if (found >= 0) return { challenge, nonce: start + found };
  }
}
