// Verificador independente, sem dependências nem código do projeto.
// Uso: node research/verify-client.mjs <origem> <pasta> <SHA-256 da chave> [commit]
// Baixa os arquivos como um navegador faria e compara com o manifesto assinado.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
const [, , origin, folder, pin, expectedCommit] = process.argv;
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const fail = (reason) => {
  throw Error(reason);
};
process.on("uncaughtException", (e) => {
  console.error("RECUSADO ·", e.message);
  process.exitCode = 1;
});
if (!origin || !folder || !/^[a-f0-9]{64}$/.test(pin ?? "")) fail("argumentos inválidos");
if (
  process.argv.length > 6 ||
  (expectedCommit !== undefined && !/^[a-f0-9]{40}$/.test(expectedCommit))
)
  fail("revisão inválida");
const base = new URL(origin);
if (
  base.username ||
  base.password ||
  base.pathname !== "/" ||
  base.search ||
  base.hash ||
  (base.protocol !== "https:" && !(base.protocol === "http:" && base.hostname === "127.0.0.1"))
)
  fail("origem inválida");
const read = (name) => readFileSync(`${folder}/${name}`);
const key = Buffer.from(read("public.txt").toString(), "base64");
if (sha256(key) !== pin) fail("a chave pública não corresponde à impressão informada");
const manifest = read("manifest.json");
const signature = Buffer.from(read("signature.txt").toString(), "base64");
const publicKey = createPublicKey({ key, format: "der", type: "spki" });
if (publicKey.asymmetricKeyType !== "ed25519" || !verify(null, manifest, publicKey, signature))
  fail("assinatura inválida");
const { version, algorithm, locks, sums } = JSON.parse(manifest);
if (
  algorithm !== "SHA-256" ||
  !Array.isArray(locks) ||
  locks.length !== 2 ||
  locks.some((value) => !/^[a-f0-9]{64}$/.test(value))
)
  fail("manifesto incompatível");
const files = [
  "adversary-worker.js",
  "font-license.txt",
  "index.html",
  "licenses.txt",
  "main.js",
  "manrope.woff2",
  "sessions-worker.js",
  "style.css",
  "worker.js",
];
// A versão experimental publicada antecede o worker do Adversary Lab.
const legacyFiles = files.filter((name) => name !== "adversary-worker.js");
const inventory = JSON.stringify(Object.keys(sums).sort());
if (inventory !== JSON.stringify(files) && inventory !== JSON.stringify(legacyFiles))
  fail("inventário inesperado");
const envelope = JSON.parse(read("provenance.json"));
const payload = Buffer.from(String(envelope.payload), "base64");
const signatureBytes = Buffer.from(String(envelope.signatures?.[0]?.sig), "base64");
const type = "application/vnd.in-toto+json";
const pae = Buffer.concat([
  Buffer.from(`DSSEv1 ${type.length} ${type} ${payload.length} `),
  payload,
]);
if (envelope.payloadType !== type || !verify(null, pae, publicKey, signatureBytes))
  fail("proveniência inválida");
const statement = JSON.parse(payload);
const definition = statement.predicate?.buildDefinition;
const dependencies = definition?.resolvedDependencies;
const source = dependencies?.[0];
const subjects = Object.fromEntries(
  statement.subject.map((entry) => [entry.name, entry.digest.sha256]),
);
const ordered = (values) =>
  JSON.stringify(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
if (
  statement._type !== "https://in-toto.io/Statement/v1" ||
  statement.predicateType !== "https://slsa.dev/provenance/v1" ||
  definition?.buildType !== "urn:entrelace:build:1" ||
  definition?.externalParameters?.version !== version ||
  source?.uri !== "git+local:entrelace" ||
  !/^[a-f0-9]{40}$/.test(source?.digest?.gitCommit ?? "") ||
  statement.subject.length !== Object.keys(sums).length ||
  ordered(subjects) !== ordered(sums) ||
  JSON.stringify(dependencies.slice(1).map((entry) => entry.digest.sha256)) !==
    JSON.stringify(locks)
)
  fail("proveniência incompatível");
if (
  expectedCommit !== undefined &&
  (source.digest.gitCommit !== expectedCommit || source.annotations?.modified !== false)
)
  fail("revisão divergente ou modificada");
for (const [name, expected] of Object.entries(sums)) {
  if (!/^[a-f0-9]{64}$/.test(expected)) fail("hash inválido");
  const url = new URL(name === "index.html" ? "/" : `/${name}`, base);
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
  if (!response.ok) fail(`${name} indisponível (${response.status})`);
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > 64 * 1024 * 1024) fail(`${name} excede o limite`);
    hash.update(chunk);
  }
  if (hash.digest("hex") !== expected) fail(`${name} difere`);
}
console.log(
  `CONFERE · versão ${version} · ${Object.keys(sums).length} arquivos servidos por ${origin}`,
);
