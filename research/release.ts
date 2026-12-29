import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
export const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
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
export function manifest(folder: string) {
  if (JSON.stringify(readdirSync(folder).sort()) !== JSON.stringify(files))
    throw Error("Inventário inesperado.");
  const sums = Object.fromEntries(
    files.map((name) => {
      const path = join(folder, name);
      if (!lstatSync(path).isFile()) throw Error("Artefato inválido.");
      return [name, digest(readFileSync(path))];
    }),
  );
  const locks = ["package-lock.json", "apps/lab/mls/package-lock.json"].map((path) =>
    digest(Buffer.from(readFileSync(path, "utf8").replaceAll("\r\n", "\n"))),
  );
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  return Buffer.from(
    `${JSON.stringify({ version, algorithm: "SHA-256", locks, sums }, null, 2)}\n`,
  );
}
const payloadType = "application/vnd.in-toto+json";
// DSSE v1. Codificação de pré-autenticação definida pelo formato.
const preAuth = (body: Buffer) =>
  Buffer.concat([Buffer.from(`DSSEv1 ${payloadType.length} ${payloadType} ${body.length} `), body]);
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
// Declaração in-toto com predicado SLSA 1. Autodeclarada por quem assina, sem construtor isolado.
function statement(data: Buffer) {
  const { version, sums, locks } = JSON.parse(data.toString("utf8"));
  return Buffer.from(
    JSON.stringify({
      _type: "https://in-toto.io/Statement/v1",
      subject: Object.entries(sums).map(([name, sha256]) => ({ name, digest: { sha256 } })),
      predicateType: "https://slsa.dev/provenance/v1",
      predicate: {
        buildDefinition: {
          buildType: "urn:entrelace:build:1",
          externalParameters: { command: "npm run build", version },
          internalParameters: { node: process.version, platform: process.platform },
          resolvedDependencies: [
            {
              uri: "git+local:entrelace",
              digest: { gitCommit: git("rev-parse", "HEAD") },
              annotations: {
                modified: git("status", "--porcelain", "--", ".", ":!docs") !== "",
              },
            },
            ...locks.map((sha256: string) => ({ name: "lockfile", digest: { sha256 } })),
          ],
        },
        runDetails: { builder: { id: "urn:entrelace:local-workstation" } },
      },
    }),
  );
}
export function publish(folder: string, destination: string, privateKey: KeyObject) {
  if (privateKey.asymmetricKeyType !== "ed25519") throw Error("Use uma chave Ed25519.");
  const data = manifest(folder);
  const key = createPublicKey(privateKey).export({ format: "der", type: "spki" });
  const body = statement(data);
  const provenance = {
    payloadType,
    payload: body.toString("base64"),
    signatures: [
      { keyid: digest(key), sig: sign(null, preAuth(body), privateKey).toString("base64") },
    ],
  };
  mkdirSync(destination, { recursive: true });
  for (const [name, value] of [
    ["manifest.json", data],
    ["signature.txt", sign(null, data, privateKey).toString("base64")],
    ["public.txt", key.toString("base64")],
    ["provenance.json", `${JSON.stringify(provenance, null, 2)}\n`],
  ] as const)
    writeFileSync(join(destination, name), value, { flag: "wx" });
  return digest(key);
}
// Chave efêmera descartada ao terminar. Demonstra o processo, sem custódia de um emissor real.
export const demonstrate = (folder: string, destination: string) =>
  publish(folder, destination, generateKeyPairSync("ed25519").privateKey);
export function check(folder: string, source: string, pin: string, expectedCommit?: string) {
  const key = Buffer.from(readFileSync(join(source, "public.txt"), "utf8"), "base64");
  if (!/^[a-f0-9]{64}$/.test(pin) || digest(key) !== pin)
    throw Error("Referência independente divergente.");
  const signature = Buffer.from(readFileSync(join(source, "signature.txt"), "utf8"), "base64");
  const data = readFileSync(join(source, "manifest.json"));
  const publicKey = createPublicKey({ key, format: "der", type: "spki" });
  if (publicKey.asymmetricKeyType !== "ed25519" || !verify(null, data, publicKey, signature))
    throw Error("Assinatura inválida.");
  if (!manifest(folder).equals(data)) throw Error("Artefato ou lockfile divergente.");
  const envelope = JSON.parse(readFileSync(join(source, "provenance.json"), "utf8"));
  const body = Buffer.from(String(envelope.payload), "base64");
  const sig = Buffer.from(String(envelope.signatures?.[0]?.sig), "base64");
  if (envelope.payloadType !== payloadType || !verify(null, preAuth(body), publicKey, sig))
    throw Error("Proveniência inválida.");
  const { subject, predicate } = JSON.parse(body.toString("utf8"));
  const sums = Object.fromEntries(
    subject.map((s: { name: string; digest: { sha256: string } }) => [s.name, s.digest.sha256]),
  );
  if (JSON.stringify(sums) !== JSON.stringify(JSON.parse(data.toString("utf8")).sums))
    throw Error("Proveniência de outros artefatos.");
  const [origin, ...locks] = predicate.buildDefinition.resolvedDependencies;
  const manifestData = JSON.parse(data.toString("utf8"));
  if (
    origin.uri !== "git+local:entrelace" ||
    !/^[a-f0-9]{40}$/.test(origin.digest.gitCommit) ||
    predicate.buildDefinition.externalParameters.version !== manifestData.version ||
    JSON.stringify(locks.map((entry: { digest: { sha256: string } }) => entry.digest.sha256)) !==
      JSON.stringify(manifestData.locks)
  )
    throw Error("Proveniência incompatível com o manifesto.");
  if (
    expectedCommit !== undefined &&
    (origin.digest.gitCommit !== expectedCommit || origin.annotations?.modified !== false)
  )
    throw Error("Revisão de origem divergente ou modificada.");
  return origin;
}
if (import.meta.main) {
  const [, , mode, dir, extra] = process.argv;
  if (mode === "demo" && dir) console.log(demonstrate("dist", dir));
  else if (mode === "keygen" && dir) {
    // Guarde fora do repositório. O arquivo permite assinar versões em seu nome.
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    writeFileSync(dir, privateKey.export({ format: "pem", type: "pkcs8" }), {
      flag: "wx",
      mode: 0o600,
    });
    console.log(digest(publicKey.export({ format: "der", type: "spki" })));
  } else if (mode === "sign" && dir && extra)
    console.log(publish("dist", dir, createPrivateKey(readFileSync(extra))));
  else if (mode === "check" && dir && extra) {
    const source = check("dist", dir, extra, process.argv[5]);
    console.log("Integridade e proveniência conferidas ·", JSON.stringify(source));
  } else
    throw Error("Use demo <pasta>, keygen <arquivo>, sign <pasta> <chave> ou check <pasta> <pin>.");
}
