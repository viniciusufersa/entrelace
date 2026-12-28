import { version } from "../../packages/version.ts";
import { prove, verifyProof, type IdentityEvent } from "../../packages/transparency.ts";
import { encode, bytes } from "../../packages/crypto.ts";
const length = (value: unknown) => bytes(JSON.stringify(value)).length;
const randomPin = () => encode(crypto.getRandomValues(new Uint8Array(32)).buffer);
export async function recordTrial() {
  const events: IdentityEvent[] = Array.from({ length: 32 }, (_, i) => ({
    version: i + 1,
    kind: i ? "recover" : "register",
    pin: randomPin(),
  }));
  const rows = [];
  for (const size of [4, 16, 32]) {
    const prior = size / 2 - 1;
    const previous = {
      name: "demo",
      size: prior,
      root: (await prove(events.slice(0, prior), 0)).root,
    };
    for (let i = 0; i < 6; i++) {
      const t = performance.now();
      const proof = await prove(events.slice(0, size), prior);
      const done = performance.now();
      await verifyProof(proof, previous);
      const end = performance.now();
      if (i)
        rows.push({
          size,
          prior,
          make: done - t,
          verify: end - done,
          inclusion: length(proof.inclusion),
          consistency: length(proof.consistency),
          checkpoint: length({ size, root: proof.root }),
        });
    }
  }
  const prefix = await prove(events.slice(0, 3), 0),
    prior = { name: "demo", size: 3, root: prefix.root };
  const a = await prove(events.slice(0, 4), 3);
  const b = await prove([...events.slice(0, 3), { ...events[3], pin: randomPin() }], 3);
  await verifyProof(a, prior);
  await verifyProof(b, prior);
  async function refused(data: typeof a, reference = prior) {
    try {
      await verifyProof(data, reference);
      return false;
    } catch (error) {
      if (error instanceof Error && error.message.includes("inconsistente")) return true;
      throw error;
    }
  }
  const controls = {
    inclusion: await refused({ ...a, inclusion: [randomPin(), ...a.inclusion.slice(1)] }),
    consistency: await refused({ ...a, consistency: [] }),
    identity: await refused({ ...a, event: { ...a.event, pin: randomPin() } }),
    fork:
      a.root !== b.root &&
      (await refused({ ...b, consistency: [] }, { ...prior, size: 4, root: a.root })),
    rollback: await refused(prefix, { ...prior, size: 4, root: a.root }),
  };
  const t = performance.now();
  const sample = new Uint8Array(65536);
  const expected = encode(await crypto.subtle.digest("SHA-256", sample));
  sample[0] = 1;
  const changed = encode(await crypto.subtle.digest("SHA-256", sample));
  const hashPairMs = performance.now() - t;
  return {
    app: version,
    started: new Date().toISOString(),
    runtime: navigator.userAgent,
    method: "RFC 9162 · SHA-256 · memória · JSON UTF-8 · 1 aquecimento e 5 medições por tamanho",
    rows,
    controls,
    artifactChanged: changed !== expected,
    hashPairMs,
    roots: [prior.root, a.root, b.root],
  };
}
