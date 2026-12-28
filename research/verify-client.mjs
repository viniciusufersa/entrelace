// Verificador independente, sem dependências nem código do projeto.
// Uso: node research/verify-client.mjs <origem> <pasta da versão> <SHA-256 da chave pública>
// Baixa os arquivos como um navegador faria e compara com o manifesto assinado.
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
const [, , origin, folder, pin] = process.argv;
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const fail = (reason) => {
  throw Error(reason);
};
process.on("uncaughtException", (e) => {
  console.error("RECUSADO ·", e.message);
  process.exitCode = 1;
});
if (!origin || !folder || !/^[a-f0-9]{64}$/.test(pin ?? "")) fail("argumentos inválidos");
const read = (name) => readFileSync(`${folder}/${name}`);
const key = Buffer.from(read("public.txt").toString(), "base64");
if (sha256(key) !== pin) fail("a chave pública não corresponde à impressão informada");
const manifest = read("manifest.json");
const signature = Buffer.from(read("signature.txt").toString(), "base64");
const publicKey = createPublicKey({ key, format: "der", type: "spki" });
if (publicKey.asymmetricKeyType !== "ed25519" || !verify(null, manifest, publicKey, signature))
  fail("assinatura inválida");
const { version, sums } = JSON.parse(manifest);
for (const [name, expected] of Object.entries(sums)) {
  const url = new URL(name === "index.html" ? "/" : `/${name}`, origin);
  const response = await fetch(url, { redirect: "error" });
  if (!response.ok) fail(`${name} indisponível (${response.status})`);
  if (sha256(Buffer.from(await response.arrayBuffer())) !== expected) fail(`${name} difere`);
}
console.log(`CONFERE · versão ${version} · ${Object.keys(sums).length} arquivos servidos por ${origin}`);
