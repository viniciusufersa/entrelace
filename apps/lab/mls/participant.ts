import { version } from "../../../packages/version.ts";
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
  mlsMessageEncoder,
  protocolVersions,
  wireformats,
  zeroOutUint8Array,
  getGroupMembers,
  clientStateEncoder,
  clientStateDecoder,
  privateKeyPackageEncoder,
  privateKeyPackageDecoder,
  defaultKeyPackageEqualityConfig,
  defaultLifetimeConfig,
  type ClientConfig,
  type ClientState,
  type MlsContext,
  type MlsMessage,
  type Decoder,
} from "ts-mls";
import { profiles, retention, unpack } from "./session.ts";
import {
  bytes,
  decode,
  encode as base64,
  seal,
  open,
  fingerprint,
  type Keys,
} from "../../../packages/crypto.ts";
import type { Identity } from "../../../packages/schema.ts";
import type { Conversation, Frame, Observation } from "../../../packages/channel.ts";

const framing = 128;
const classes = [1024, 2560, 4608];
const binary = (value: Uint8Array) => base64(value.slice().buffer);
const pack = (message: MlsMessage) => binary(encode(mlsMessageEncoder, message));
function requireValid(ok: unknown): asserts ok {
  if (!ok) throw Error("Estado ou identidade MLS divergente. Encerre e estabeleça outra sessão.");
}
function restore<T>(decoder: Decoder<T>, data?: string) {
  requireValid(data);
  const raw = decode(data);
  const result = decoder(raw, 0);
  requireValid(result && result[1] === raw.length);
  return result[0];
}
function publicPackage(data?: string) {
  requireValid(data);
  const m = unpack(decode(data));
  requireValid(
    m.wireformat === wireformats.mls_key_package &&
      m.keyPackage.cipherSuite === 0xf00d &&
      m.keyPackage.version === protocolVersions.mls10,
  );
  return m.keyPackage;
}
export async function participant(keys: Keys, peer: Identity, c: Conversation) {
  const cipherSuite = await getCiphersuiteImpl(profiles[0]);
  const own = await fingerprint(keys.device);
  requireValid(
    cipherSuite.id === 0xf00d &&
      c.version === 1 &&
      c.peer === peer.name &&
      c.pin === (await fingerprint(peer)),
  );
  const credential = (pin: string) => bytes(JSON.stringify([c.sid, pin]));
  const matches = (identity: Uint8Array, key: Uint8Array) =>
    (binary(identity) === binary(credential(own)) && binary(key) === c.localKey) ||
    (binary(identity) === binary(credential(c.pin)) && binary(key) === c.remoteKey);
  const clientConfig: ClientConfig = {
    keyRetentionConfig: retention,
    keyPackageEqualityConfig: defaultKeyPackageEqualityConfig,
    paddingConfig: { kind: "padUntilLength", padUntilLength: 1024 },
    lifetimeConfig: defaultLifetimeConfig,
  };
  const context: MlsContext = {
    cipherSuite,
    clientConfig,
    authService: {
      batchSize: 2,
      async validateCredentialBatch(batches) {
        for (const item of batches.flat())
          if (
            !("identity" in item.credential) ||
            !matches(item.credential.identity, item.signaturePublicKey)
          )
            return { kind: "error", error: "Credencial inválida." };
        return { kind: "ok" };
      },
    },
  };
  function check(state: ClientState, epoch: number) {
    const g = state.groupContext;
    const members = getGroupMembers(state);
    requireValid(
      g.version === protocolVersions.mls10 &&
        g.cipherSuite === cipherSuite.id &&
        binary(g.groupId) === binary(bytes(c.sid)) &&
        g.epoch === BigInt(epoch) &&
        members.length === 2 &&
        c.localKey !== c.remoteKey,
    );
    for (const m of members)
      requireValid(
        "identity" in m.credential && matches(m.credential.identity, m.signaturePublicKey),
      );
    const mine = members.findIndex((m) => binary(m.signaturePublicKey) === c.localKey);
    requireValid(mine >= 0 && binary(members[1 - mine].signaturePublicKey) === c.remoteKey);
    return mine;
  }
  function advance(state: ClientState, epoch: number, consumed: Uint8Array[] = []) {
    const mine = check(state, epoch);
    c.state = binary(encode(clientStateEncoder, state));
    consumed.forEach(zeroOutUint8Array);
    c.epoch = epoch;
    c.phase = "active";
    delete c.offer;
    return mine;
  }
  async function bind(f: Frame) {
    f.binding = await seal(
      keys,
      peer,
      JSON.stringify(["MLS 1.0", f.suite, c.sid, f.kind, c.localKey]),
      "mls",
    );
  }
  async function authenticate(f: Frame) {
    requireValid(f.binding);
    const value = JSON.parse(await open(keys, peer, f.binding, "mls"));
    requireValid(
      Array.isArray(value) &&
        value.length === 5 &&
        value[0] === "MLS 1.0" &&
        value[1] === 0xf00d &&
        value[2] === c.sid &&
        value[3] === f.kind &&
        typeof value[4] === "string" &&
        decode(value[4]).length === 32,
    );
    c.remoteKey = value[4];
  }
  async function establish(out: Frame, offer?: Frame) {
    requireValid(
      c.seq === 0 &&
        !c.state &&
        !c.localKey &&
        out.sid === c.sid &&
        out.kind === (offer ? "welcome" : "offer"),
    );
    const pair = await generateKeyPackage({
      cipherSuite,
      credential: { credentialType: defaultCredentialTypes.basic, identity: credential(own) },
    });
    c.localKey = binary(pair.publicPackage.leafNode.signaturePublicKey);
    if (!offer) {
      c.state = binary(encode(privateKeyPackageEncoder, pair.privatePackage));
      c.offer = out.data = pack({
        version: protocolVersions.mls10,
        wireformat: wireformats.mls_key_package,
        keyPackage: pair.publicPackage,
      });
      c.phase = "waiting";
    } else {
      requireValid(offer.sid === c.sid && offer.kind === "offer" && offer.seq === 1);
      await authenticate(offer);
      const initial = await createGroup({
        context,
        groupId: bytes(c.sid),
        keyPackage: pair.publicPackage,
        privateKeyPackage: pair.privatePackage,
      });
      const add = await processKeyPackage({
        context,
        state: initial,
        keyPackage: publicPackage(offer.data),
      });
      const joined = await createCommit({
        context,
        state: initial,
        extraProposals: [add],
        ratchetTreeExtension: true,
      });
      requireValid(joined.welcome);
      out.data = pack(joined.welcome);
      advance(joined.newState, 1, joined.consumed);
    }
    await bind(out);
  }
  function proof(f: Frame, state: ClientState, index: number): Observation {
    const generation = state.secretTree.leafNodes[index * 2]?.application.generation;
    requireValid(generation > 0);
    return {
      app: version,
      pin: c.pin,
      sid: c.sid,
      epoch: c.epoch,
      seq: f.seq,
      generation: generation - 1,
      binary: decode(f.data).length,
      json: bytes(JSON.stringify(f)).length,
    };
  }
  async function send(f: Frame, text?: string) {
    requireValid(c.phase === "active" && f.sid === c.sid && f.seq === c.seq + 1);
    const state = restore(clientStateDecoder, c.state);
    check(state, c.epoch);
    if (f.kind === "commit") {
      const result = await createCommit({ context, state });
      f.data = pack(result.commit);
      advance(result.newState, c.epoch + 1, result.consumed);
      return;
    }
    requireValid(
      f.kind === "message" && text?.trim() && text !== undefined && bytes(text).length <= 4096,
    );
    // RFC 9420 §15.1. Três classes de tamanho no lugar do comprimento exato acima de 256 B.
    const size = classes.find((n) => n >= bytes(text).length + framing) ?? classes[2];
    const result = await createApplicationMessage({
      context: {
        ...context,
        clientConfig: {
          ...clientConfig,
          paddingConfig: { kind: "padUntilLength", padUntilLength: size },
        },
      },
      state,
      message: bytes(text),
    });
    f.data = pack(result.message);
    const mine = advance(result.newState, c.epoch, result.consumed);
    return proof(f, result.newState, mine);
  }
  async function receive(f: Frame) {
    requireValid(f.v === 2 && f.suite === 0xf00d && c.sid === f.sid && f.seq === c.seq + 1);
    const msg = unpack(decode(f.data));
    if (f.kind === "welcome") {
      requireValid(
        c.phase === "waiting" &&
          c.seq === 1 &&
          msg.wireformat === wireformats.mls_welcome &&
          msg.welcome.cipherSuite === cipherSuite.id,
      );
      await authenticate(f);
      const joined = await joinGroup({
        context,
        welcome: msg.welcome,
        keyPackage: publicPackage(c.offer),
        privateKeys: restore(privateKeyPackageDecoder, c.state),
      });
      advance(joined, 1);
      return;
    }
    requireValid(
      c.phase === "active" &&
        !f.binding &&
        (msg.wireformat === wireformats.mls_private_message ||
          msg.wireformat === wireformats.mls_public_message),
    );
    const state = restore(clientStateDecoder, c.state);
    const mine = check(state, c.epoch);
    const result = await processMessage({ context, state, message: msg });
    if (f.kind === "commit") {
      requireValid(result.kind === "newState");
      advance(result.newState, c.epoch + 1, result.consumed);
      return;
    }
    requireValid(
      f.kind === "message" &&
        msg.wireformat === wireformats.mls_private_message &&
        result.kind === "applicationMessage" &&
        result.senderLeafIndex === 1 - mine,
    );
    const text = new TextDecoder("utf-8", { fatal: true }).decode(result.message);
    requireValid(text.trim() && result.message.length <= 4096);
    advance(result.newState, c.epoch, result.consumed);
    return { text, mls: proof(f, result.newState, 1 - mine) };
  }
  return { establish, receive, send };
}
