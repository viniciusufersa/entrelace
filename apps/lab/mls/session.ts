import {
  createApplicationMessage,
  createCommit,
  createGroup,
  defaultCredentialTypes,
  joinGroup,
  processMessage,
  processKeyPackage,
  getCiphersuiteImpl,
  generateKeyPackage,
  encode,
  decode,
  mlsMessageEncoder,
  mlsMessageDecoder,
  protocolVersions,
  wireformats,
  zeroOutUint8Array,
  getGroupMembers,
  clientStateEncoder,
  clientStateDecoder,
  defaultKeyPackageEqualityConfig,
  defaultPaddingConfig,
  defaultLifetimeConfig,
  type ClientState,
  type MlsContext,
  type MlsMessage,
} from "ts-mls";
import { bytes } from "../../../packages/crypto.ts";

export const profiles = [
  "MLS_256_XWING_AES256GCM_SHA512_Ed25519",
  "MLS_256_XWING_AES256GCM_SHA256_MLDSA65",
] as const;
type Profile = (typeof profiles)[number];
const same = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);
const now = () => performance.now();
export function unpack(input: Uint8Array) {
  const parsed = mlsMessageDecoder(input, 0);
  if (!parsed || parsed[1] !== input.length) throw Error("Quadro MLS inválido.");
  const frame = parsed[0];
  if (!frame || frame.version !== protocolVersions.mls10) throw Error("Versão MLS inválida.");
  return frame;
}
const pack = (frame: MlsMessage) => encode(mlsMessageEncoder, frame);
export const retention = {
  retainKeysForGenerations: 4,
  retainKeysForEpochs: 0,
  maximumForwardRatchetSteps: 12,
};
export async function start(profile: Profile) {
  if (!profiles.includes(profile)) throw Error("Suíte não habilitada.");
  const cipherSuite = await getCiphersuiteImpl(profile);
  const begin = now();
  async function participant(name: string) {
    return generateKeyPackage({
      cipherSuite,
      credential: { credentialType: defaultCredentialTypes.basic, identity: bytes(name) },
    });
  }
  const a = await participant("ana");
  const b = await participant("bia");
  const keyMs = now() - begin;
  const pins = [a, b].map((p) => p.publicPackage.leafNode);
  const context: MlsContext = {
    cipherSuite,
    clientConfig: {
      keyRetentionConfig: retention,
      keyPackageEqualityConfig: defaultKeyPackageEqualityConfig,
      paddingConfig: defaultPaddingConfig,
      lifetimeConfig: defaultLifetimeConfig,
    },
    authService: {
      batchSize: 2,
      async validateCredentialBatch(batches) {
        for (const { credential, signaturePublicKey } of batches.flat()) {
          if (
            !("identity" in credential) ||
            !pins.some(
              (p) =>
                "identity" in p.credential &&
                same(p.credential.identity, credential.identity) &&
                same(p.signaturePublicKey, signaturePublicKey),
            )
          )
            return { kind: "error", error: "Identidade desconhecida." };
        }
        return { kind: "ok" };
      },
    },
  };
  const sessionId = crypto.randomUUID();
  const groupId = bytes(sessionId);
  const initial = await createGroup({
    context,
    groupId,
    keyPackage: a.publicPackage,
    privateKeyPackage: a.privatePackage,
  });
  const kp = pack({
    version: protocolVersions.mls10,
    wireformat: wireformats.mls_key_package,
    keyPackage: b.publicPackage,
  });
  const frame = unpack(kp);
  if (
    frame.wireformat !== wireformats.mls_key_package ||
    frame.keyPackage.cipherSuite !== cipherSuite.id
  )
    throw Error("Pacote incompatível.");
  const add = await processKeyPackage({ context, state: initial, keyPackage: frame.keyPackage });
  const joined = await createCommit({
    context,
    state: initial,
    extraProposals: [add],
    ratchetTreeExtension: true,
  });
  if (!joined.welcome) throw Error("Welcome ausente.");
  const welcome = pack(joined.welcome);
  const invitation = unpack(welcome);
  if (invitation.wireformat !== wireformats.mls_welcome) throw Error("Welcome inválido.");
  const other = await joinGroup({
    context,
    welcome: invitation.welcome,
    keyPackage: b.publicPackage,
    privateKeys: b.privatePackage,
  });
  joined.consumed.forEach(zeroOutUint8Array);
  const states = [joined.newState, other];
  let pending = 0,
    closed = false;
  let tail = Promise.resolve();
  function serial<T>(op: () => Promise<T>) {
    if (closed) return Promise.reject<T>(Error("Sessão encerrada."));
    pending++;
    const task = tail
      .then(() => {
        if (closed) throw Error("Sessão encerrada.");
        return op();
      })
      .finally(() => {
        pending--;
        if (closed) states.length = 0;
      });
    tail = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }
  function consistent() {
    for (const state of states) {
      const members = getGroupMembers(state);
      if (
        state.groupContext.cipherSuite !== cipherSuite.id ||
        !same(state.groupContext.groupId, groupId) ||
        members.length !== 2 ||
        !pins.every((p) => members.some((m) => same(m.signaturePublicKey, p.signaturePublicKey)))
      )
        throw Error("Identidade ou sessão divergente.");
    }
    if (
      !same(
        states[0].groupContext.confirmedTranscriptHash,
        states[1].groupContext.confirmedTranscriptHash,
      ) ||
      states[0].groupContext.epoch !== states[1].groupContext.epoch
    )
      throw Error("Transcrições divergentes.");
  }
  consistent();
  const setup = {
    sessionId,
    profile,
    suite: cipherSuite.id,
    keyMs,
    setupMs: now() - begin,
    packageBytes: kp.length,
    welcomeBytes: welcome.length,
    retention,
  };
  function advance(index: number, result: { newState: ClientState; consumed: Uint8Array[] }) {
    states[index] = result.newState;
    result.consumed.forEach(zeroOutUint8Array);
  }
  async function send(index: number, message: Uint8Array) {
    const result = await createApplicationMessage({ context, state: states[index], message });
    const encoded = pack(result.message);
    advance(index, result);
    return encoded;
  }
  async function receive(index: number, wire: Uint8Array) {
    const message = unpack(wire);
    if (message.wireformat !== wireformats.mls_private_message) throw Error("Formato inválido.");
    const result = await processMessage({ context, state: states[index], message });
    if (result.kind !== "applicationMessage" || result.senderLeafIndex !== 1 - index)
      throw Error("Remetente inválido.");
    advance(index, result);
    return result.message;
  }
  async function renew(index: number) {
    const before = states[index].groupContext.epoch;
    const result = await createCommit({ context, state: states[index] });
    const encoded = pack(result.commit);
    const message = unpack(encoded);
    if (
      message.wireformat !== wireformats.mls_private_message &&
      message.wireformat !== wireformats.mls_public_message
    )
      throw Error("Commit inválido.");
    const processed = await processMessage({ context, state: states[1 - index], message });
    if (processed.kind !== "newState" || processed.newState.groupContext.epoch !== before + 1n)
      throw Error("Época inválida.");
    advance(index, result);
    advance(1 - index, processed);
    consistent();
    return encoded.length;
  }
  function checkpoint() {
    if (closed || pending) throw Error("Estado indisponível para serialização.");
    const begin = now();
    let size = 0;
    for (const [i, state] of states.entries()) {
      const encoded = encode(clientStateEncoder, state);
      size += encoded.length;
      const restored = decode(clientStateDecoder, encoded);
      if (!restored) throw Error("Estado inválido.");
      states[i] = restored;
    }
    consistent();
    return { stateBytes: size, codecMs: now() - begin };
  }
  return {
    setup,
    send: (i: number, m: Uint8Array) => serial(() => send(i, m)),
    receive: (i: number, m: Uint8Array) => serial(() => receive(i, m)),
    renew: (i: number) =>
      serial(async () => {
        try {
          return await renew(i);
        } catch (e) {
          closed = true;
          throw e;
        }
      }),
    checkpoint,
    retentionReport() {
      if (closed || pending) throw Error("Sessão indisponível.");
      return states.map((s) => ({
        previousEpochs: s.historicalReceiverData.size,
        skipped: Object.values(s.secretTree.leafNodes).reduce(
          (n, leaf) => n + Object.keys(leaf.application.unusedGenerations).length,
          0,
        ),
      }));
    },
    epoch: () => Number(states[0].groupContext.epoch),
    close() {
      closed = true;
      if (!pending) states.length = 0;
    },
  };
}
export async function signatures(profile: Profile, payload: Uint8Array) {
  const { signature } = await getCiphersuiteImpl(profile);
  const t = now();
  const pair = await signature.keygen();
  const k = now();
  const sig = await signature.sign(pair.signKey, payload);
  const s = now();
  const valid = await signature.verify(pair.publicKey, payload, sig);
  const v = now();
  zeroOutUint8Array(pair.signKey);
  if (!valid) throw Error("Assinatura sintética inválida.");
  return {
    publicBytes: pair.publicKey.length,
    signatureBytes: sig.length,
    generationMs: k - t,
    signMs: s - k,
    verifyMs: v - s,
  };
}
