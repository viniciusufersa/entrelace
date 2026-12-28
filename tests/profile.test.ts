import { test } from "node:test";
import assert from "node:assert/strict";
import vector from "./mlswg.json" with { type: "json" };
import { deriveSecret } from "../apps/lab/mls/node_modules/ts-mls/dist/src/crypto/kdf.js";
import { verifyWithLabel } from "../apps/lab/mls/node_modules/ts-mls/dist/src/crypto/signature.js";
import { getCiphersuiteImpl } from "../apps/lab/mls/node_modules/ts-mls/dist/src/index.js";
import { profiles, start } from "../apps/lab/mls/session.ts";
test("should_match_when_using_mlswg_suite_one_vectors", async () => {
  const suite = await getCiphersuiteImpl("MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519");
  assert.equal(suite.id, vector.cipher_suite);
  const hex = (value: string) => Buffer.from(value, "hex");
  const { derive_secret: d, verification: v } = vector;
  assert.equal(
    Buffer.from(await deriveSecret(hex(d.input), d.label, suite.kdf)).toString("hex"),
    d.out,
  );
  assert.ok(
    await verifyWithLabel(hex(v.pub), v.label, hex(v.content), hex(v.signature), suite.signature),
  );
});
test("should_reject_when_frame_has_extra_bytes_or_wrong_version", async () => {
  for (const [i, profile] of profiles.entries()) {
    const s = await start(profile);
    try {
      assert.equal(s.setup.suite, [0xf00d, 0xf017][i]);
      const frame = await s.send(0, Uint8Array.of(42));
      const version = frame.slice();
      version[1] = 2;
      const changed = frame.slice();
      changed[changed.length - 1] ^= 1;
      for (const bad of [version, frame.slice(0, -1), Uint8Array.of(...frame, 1), changed])
        await assert.rejects(s.receive(1, bad));
      assert.deepEqual([...(await s.receive(1, frame))], [42]);
    } finally {
      s.close();
    }
  }
});
import vectors from "./mls-wire.json" with { type: "json" };
import {
  encode,
  mlsMessageEncoder,
  wireformats,
} from "../apps/lab/mls/node_modules/ts-mls/dist/src/index.js";
import { unpack } from "../apps/lab/mls/session.ts";
import { verifyKeyPackage } from "../apps/lab/mls/node_modules/ts-mls/dist/src/keyPackage.js";
import { ciphersuiteValues } from "../apps/lab/mls/node_modules/ts-mls/dist/src/crypto/ciphersuite.js";
import { makeNobleSignatureImpl } from "../apps/lab/mls/node_modules/ts-mls/dist/src/crypto/implementation/default/makeNobleSignatureImpl.js";
import { makeHashImpl } from "../apps/lab/mls/node_modules/ts-mls/dist/src/crypto/implementation/default/makeHashImpl.js";
import {
  confirmedTranscriptHashInputDecoder,
  createConfirmedHash,
  createInterimHash,
} from "../apps/lab/mls/node_modules/ts-mls/dist/src/transcriptHash.js";
import { authenticatedContentDecoder } from "../apps/lab/mls/node_modules/ts-mls/dist/src/authenticatedContent.js";
const hex = (value: string) => Uint8Array.from(Buffer.from(value, "hex"));
test("should_match_when_roundtripping_mlswg_public_frames", async () => {
  for (const value of [...vectors.messages, ...vectors.packages]) {
    const frame = unpack(hex(value));
    assert.equal(Buffer.from(encode(mlsMessageEncoder, frame)).toString("hex"), value);
    if (frame.wireformat === wireformats.mls_key_package) {
      const suite =
        ciphersuiteValues[frame.keyPackage.cipherSuite as keyof typeof ciphersuiteValues];
      assert.ok(
        await verifyKeyPackage(frame.keyPackage, await makeNobleSignatureImpl(suite.signature)),
      );
    }
  }
});
test("should_match_when_computing_mlswg_transcripts", async () => {
  for (const v of vectors.transcripts) {
    const data = hex(v.authenticated_content);
    const parsed = authenticatedContentDecoder(data, 0);
    const input = confirmedTranscriptHashInputDecoder(data, 0);
    assert.ok(parsed && input && parsed[1] === data.length && "confirmationTag" in parsed[0].auth);
    const hash = makeHashImpl(
      crypto.subtle,
      ciphersuiteValues[v.cipher_suite as keyof typeof ciphersuiteValues].hash,
    );
    const confirmed = await createConfirmedHash(
      hex(v.interim_transcript_hash_before),
      input[0],
      hash,
    );
    assert.deepEqual(confirmed, hex(v.confirmed_transcript_hash_after));
    assert.deepEqual(
      await createInterimHash(confirmed, parsed[0].auth.confirmationTag, hash),
      hex(v.interim_transcript_hash_after),
    );
  }
});
