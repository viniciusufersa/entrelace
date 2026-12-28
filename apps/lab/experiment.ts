import { OpenError, Aes256Gcm, CipherSuite, HkdfSha256, DhkemX25519HkdfSha256 } from "@hpke/core";
import { MlKem768 } from "@hpke/ml-kem";
import { XWing } from "@hpke/hybridkem-x-wing";
const now = () => performance.now();
function resolution() {
  let prev = now(),
    min = Infinity;
  for (let i = 0; i < 20000; i++) {
    const t = now();
    if (t > prev) min = Math.min(min, t - prev);
    prev = t;
  }
  return Number.isFinite(min) ? min : null;
}
export const metrics = {
  setupMs: "Contextos HPKE",
  keyMs: "Geração de par",
  encapMs: "Encapsulamento KEM",
  decapMs: "Desencapsulamento KEM",
  senderMs: "Contexto emissor",
  recipientMs: "Contexto receptor",
  sealMs: "Cifra",
  openMs: "Abertura",
  batchSealMs: "Cifra em lote",
  batchOpenMs: "Abertura em lote",
};
const batch = 8;
const suites = [
  ["X25519", new DhkemX25519HkdfSha256()],
  ["ML-KEM-768", new MlKem768()],
  ["X-Wing", new XWing()],
] as const;
async function sample(
  suite: CipherSuite,
  algorithm: string,
  index: number,
  payload: Uint8Array<ArrayBuffer>,
) {
  const start = now();
  const keys = await suite.kem.generateKeyPair();
  const generated = now();
  const sender = await suite.createSenderContext({ recipientPublicKey: keys.publicKey });
  const sent = now();
  const recipient = await suite.createRecipientContext({
    recipientKey: keys.privateKey,
    enc: sender.enc,
  });
  const ready = now();
  const body = await sender.seal(payload);
  const encrypted = now();
  const plain = await recipient.open(body);
  const end = now();
  if (
    !payload.every((v, i) => v === new Uint8Array(plain)[i]) ||
    plain.byteLength !== payload.length
  )
    throw Error("Falha de interoperabilidade");
  // Medições adicionais independentes do cronômetro dos contextos.
  const begin = now();
  const kem = await suite.kem.encap({ recipientPublicKey: keys.publicKey });
  const middle = now();
  const recovered = await suite.kem.decap({ recipientKey: keys.privateKey, enc: kem.enc });
  const finish = now();
  const reference = new Uint8Array(kem.sharedSecret);
  const result = new Uint8Array(recovered);
  if (result.length !== reference.length || !reference.every((v, i) => v === result[i]))
    throw Error("KEM inconsistente");
  const blocks = [];
  const batchStart = now();
  for (let i = 0; i < batch; i++) blocks.push(await sender.seal(payload));
  const batchMiddle = now();
  for (const block of blocks) await recipient.open(block);
  const batchEnd = now();
  const row = {
    encapMs: middle - begin,
    decapMs: finish - middle,
    batchSealMs: (batchMiddle - batchStart) / batch,
    batchOpenMs: (batchEnd - batchMiddle) / batch,
    overheadBytes: sender.enc.byteLength + body.byteLength - payload.length,
    algorithm,
    index,
    keyMs: generated - start,
    senderMs: sent - generated,
    recipientMs: ready - sent,
    setupMs: ready - generated,
    sealMs: encrypted - ready,
    openMs: end - encrypted,
    publicBytes: (await suite.kem.serializePublicKey(keys.publicKey)).byteLength,
    secretBytes: (await suite.kem.serializePrivateKey(keys.privateKey)).byteLength,
    encBytes: sender.enc.byteLength,
    bodyBytes: body.byteLength,
    wireBytes: sender.enc.byteLength + body.byteLength,
  };
  const check = await suite.createRecipientContext({
    recipientKey: keys.privateKey,
    enc: sender.enc,
  });
  const altered = new Uint8Array(body.slice(0));
  altered[0] ^= 1;
  let rejected = false;
  try {
    await check.open(altered);
  } catch (error) {
    if (!(error instanceof OpenError)) throw error;
    rejected = true;
  }
  if (!rejected) throw Error("Adulteração aceita");
  return {
    row,
    example: {
      algorithm,
      cipher: btoa(String.fromCharCode(...new Uint8Array(body))),
      plain: new TextDecoder().decode(plain),
      rejected,
    },
  };
}
export type Row = Awaited<ReturnType<typeof sample>>["row"];
export function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.ceil(p * sorted.length) - 1];
  return {
    p25: q(0.25),
    median: q(0.5),
    p75: q(0.75),
    p95: q(0.95),
    iqr: q(0.75) - q(0.25),
    zeros: sorted.filter((x) => x === 0).length,
  };
}
export async function run(
  count = 30,
  warmup = 5,
  size = 64,
  progress?: (done: number, total: number) => void,
) {
  if (
    ![count, warmup, size].every(Number.isInteger) ||
    count < 5 ||
    count > 150 ||
    warmup < 0 ||
    warmup > 30 ||
    size < 16 ||
    size > 4096
  )
    throw Error("Parâmetros fora dos limites.");
  const payload = new TextEncoder()
    .encode("Entrelace • teste de integridade".padEnd(size, "."))
    .slice(0, size);
  const tickMs = resolution();
  const engines = suites.map(([algorithm, kem]) => ({
    algorithm,
    suite: new CipherSuite({ kem, kdf: new HkdfSha256(), aead: new Aes256Gcm() }),
  }));
  const rows: Row[] = [];
  const examples = [];
  const started = new Date().toISOString();
  for (let i = -warmup; i < count; i++) {
    for (let j = 0; j < engines.length; j++) {
      const { algorithm, suite } = engines[(i + warmup + j) % engines.length];
      const { row, example } = await sample(suite, algorithm, i + 1, payload);
      progress?.((i + warmup) * 3 + j + 1, (count + warmup) * 3);
      if (i >= 0) rows.push(row);
      if (i === 0) examples.push(example);
    }
  }
  const summary = engines.map(({ algorithm }) => {
    const group = rows.filter((r) => r.algorithm === algorithm);
    const { publicBytes, secretBytes, encBytes, bodyBytes, wireBytes } = group[0];
    const times = Object.fromEntries(
      (Object.keys(metrics) as (keyof typeof metrics)[]).map((k) => [
        k,
        stats(group.map((r) => r[k])),
      ]),
    );
    return { algorithm, publicBytes, secretBytes, encBytes, bodyBytes, wireBytes, times };
  });
  return {
    method: "HPKE Base · HKDF-SHA-256 · AES-256-GCM",
    tickMs,
    batch,
    started,
    count,
    warmup,
    payloadBytes: payload.length,
    summary,
    examples,
    rows,
  };
}
export function csv(rows: Row[]) {
  return [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]
    .map((line) => line.join(","))
    .join("\r\n");
}
