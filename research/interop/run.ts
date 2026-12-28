import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { delimiter, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import {
  createApplicationMessage,
  createCommit,
  createGroup,
  getGroupMembers,
  generateKeyPackage,
  getCiphersuiteImpl,
  processKeyPackage,
  processMessage,
  defaultCredentialTypes,
  encode,
  mlsMessageEncoder,
  wireformats,
  zeroOutUint8Array,
  type MlsContext,
  type MlsMessage,
} from "../../apps/lab/mls/node_modules/ts-mls/dist/src/index.js";
import { unpack } from "../../apps/lab/mls/session.ts";
import { bytes } from "../../packages/crypto.ts";

const dir = resolve(process.argv[2]);
const peer = spawn(
  "java",
  [
    "-cp",
    ["bcmls", "bcpkix", "bcprov", "bcutil"]
      .map((name) => join(dir, `${name}-jdk18on-1.87.jar`))
      .join(delimiter),
    "research/interop/Peer.java",
  ],
  { stdio: ["pipe", "pipe", "inherit"], timeout: 120000 },
);
const done = once(peer, "exit");
const lines = createInterface({ input: peer.stdout })[Symbol.asyncIterator]();
const sizes: Record<string, number> = {};
async function read(step: string) {
  const line = await lines.next();
  if (line.done) throw Error(`Par Java interrompido em ${step}`);
  const wire = Uint8Array.from(Buffer.from(line.value, "base64"));
  sizes[step] = wire.length;
  return unpack(wire);
}
function send(step: string, frame: MlsMessage) {
  const wire = encode(mlsMessageEncoder, frame);
  sizes[step] = wire.length;
  peer.stdin.write(`${Buffer.from(wire).toString("base64")}\n`);
}
try {
  const cipherSuite = await getCiphersuiteImpl("MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519");
  const a = await generateKeyPackage({
    cipherSuite,
    credential: { credentialType: defaultCredentialTypes.basic, identity: bytes("ana") },
  });
  const frame = await read("keyPackage");
  assert(frame.wireformat === wireformats.mls_key_package && frame.keyPackage.cipherSuite === 1);
  const b = frame.keyPackage;
  assert("identity" in b.leafNode.credential);
  assert.deepEqual(b.leafNode.credential.identity, bytes("bia"));
  const pins = [a.publicPackage.leafNode, b.leafNode];
  const context: MlsContext = {
    cipherSuite,
    authService: {
      batchSize: 2,
      async validateCredentialBatch(batches) {
        for (const { credential, signaturePublicKey } of batches.flat()) {
          if (
            !("identity" in credential) ||
            !pins.some(
              (p) =>
                "identity" in p.credential &&
                Buffer.from(p.credential.identity).equals(credential.identity) &&
                Buffer.from(p.signaturePublicKey).equals(signaturePublicKey),
            )
          )
            return { kind: "error", error: "Credencial inesperada." };
        }
        return { kind: "ok" };
      },
    },
  };
  const initial = await createGroup({
    context,
    groupId: bytes(crypto.randomUUID()),
    keyPackage: a.publicPackage,
    privateKeyPackage: a.privatePackage,
  });
  const add = await processKeyPackage({ context, state: initial, keyPackage: b });
  const joined = await createCommit({
    context,
    state: initial,
    extraProposals: [add],
    ratchetTreeExtension: true,
  });
  assert(joined.welcome);
  send("welcome", joined.welcome);
  joined.consumed.forEach(zeroOutUint8Array);
  let state = joined.newState;
  for (const epoch of [1, 2]) {
    assert.equal(state.groupContext.epoch, BigInt(epoch));
    const sent = await createApplicationMessage({ context, state, message: bytes(`ana-${epoch}`) });
    send(`ts${epoch}`, sent.message);
    sent.consumed.forEach(zeroOutUint8Array);
    const message = await read(`java${epoch}`);
    assert(message.wireformat === wireformats.mls_private_message);
    const reply = await processMessage({ context, state: sent.newState, message });
    assert(reply.kind === "applicationMessage" && reply.senderLeafIndex === 1);
    assert.deepEqual(reply.message, bytes(`bia-${epoch}`));
    reply.consumed.forEach(zeroOutUint8Array);
    if (epoch === 2) break;
    const proposal = await read("update");
    assert(proposal.wireformat === wireformats.mls_public_message);
    const pending = await processMessage({ context, state: reply.newState, message: proposal });
    assert(pending.kind === "newState");
    const updates = Object.values(pending.newState.unappliedProposals);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].senderLeafIndex, 1);
    pending.consumed.forEach(zeroOutUint8Array);
    const renewal = await createCommit({ context, state: pending.newState });
    send("commit", renewal.commit);
    state = renewal.newState;
    const members = getGroupMembers(state);
    assert.equal(members.length, 2);
    assert.deepEqual(members[1].signaturePublicKey, b.leafNode.signaturePublicKey);
    assert.notDeepEqual(members[1].hpkePublicKey, b.leafNode.hpkePublicKey);
    renewal.consumed.forEach(zeroOutUint8Array);
  }
  assert.equal((await done)[0], 0);
  console.log(
    JSON.stringify({
      suite: "0x0001",
      epochs: [1, 2],
      bidirectional: true,
      unsupportedBC: ["0xf00d", "0xf017"],
      sizes,
    }),
  );
} finally {
  peer.stdin.end();
  if (peer.exitCode === null) peer.kill();
}
