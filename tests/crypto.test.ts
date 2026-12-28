import test from "node:test";
import assert from "node:assert/strict";
import { ml_kem768_x25519 as noble } from "@noble/post-quantum/hybrid.js";
import { XWing } from "@hpke/hybridkem-x-wing";
import { decode, encode, generate, open, seal } from "../packages/crypto.ts";
test("should_preserve_when_vault_exceeds_argument_limit", () => {
  const data = new Uint8Array(300000).fill(137);
  assert.deepEqual(decode(encode(data.buffer)), data);
});
import { envelope } from "../packages/schema.ts";
const a = await generate("alice"),
  b = await generate("bruno");
test("should_match_when_using_xwing_06_appendix_c", async () => {
  const hex = (s: string) => new Uint8Array(Buffer.from(s, "hex"));
  const seed = hex("7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26");
  const randomness = hex(
    "3cb1eea988004b93103cfb0aeefd2a686e01fa4a58e8a3639ca8a1e3f9ae57e235b8cc873c23dc62b8d260169afa2f75ab916a58d974918835d25e6a435085b2",
  );
  const expected = hex("d2df0522128f09dd8e2c92b1e905c793d8f57a54c3da25861f10bf4ca613e384");
  const { cipherText, sharedSecret } = noble.encapsulate(noble.keygen(seed).publicKey, randomness);
  assert.deepEqual(sharedSecret, expected);
  const kem = new XWing();
  const recipientKey = await kem.deserializePrivateKey(seed.buffer);
  assert.deepEqual(
    new Uint8Array(await kem.decap({ recipientKey, enc: new Uint8Array(cipherText) })),
    expected,
  );
  assert.deepEqual(noble.getPublicKey(decode(a.secret)), decode(a.device.kem));
});
test("should_open_when_delivered_out_of_order", async () => {
  const texts = ["um", "ação 🪁", "x".repeat(4096)];
  const sent = await Promise.all(texts.map((text) => seal(a, b.device, text)));
  for (const i of [2, 0, 1]) assert.equal(await open(b, a.device, sent[i]), texts[i]);
  await assert.rejects(seal(a, b.device, "á".repeat(2049)));
});
test("should_reject_when_identity_or_payload_changes", async () => {
  const e = await seal(a, b.device, "teste");
  await assert.rejects(open(b, (await generate("alice")).device, e));
  await assert.rejects(open(a, a.device, e));
  for (const k of ["body", "sig", "enc", "sender", "recipient"] as const) {
    const v = e[k];
    await assert.rejects(open(b, a.device, { ...e, [k]: (v[0] === "A" ? "B" : "A") + v.slice(1) }));
  }
  assert.equal(envelope.safeParse({ ...e, v: 0 }).success, false);
});
test("should_roundtrip_when_random_unicode_and_reject_extra_fields", async () => {
  for (let i = 1; i <= 12; i++) {
    const text = `!${Array.from(crypto.getRandomValues(new Uint8Array(i * 16)), (v) => String.fromCodePoint(0x400 + v)).join("")}`;
    const e = await seal(a, b.device, text);
    assert.equal(await open(b, a.device, e), text);
    assert.equal(envelope.safeParse({ ...e, [crypto.randomUUID()]: text }).success, false);
  }
});
test("should_match_when_hpke_encapsulates_for_noble", async () => {
  const kem = new XWing();
  const recipientPublicKey = await kem.deserializePublicKey(decode(a.device.kem).buffer);
  const result = await kem.encap({ recipientPublicKey });
  const recovered = noble.decapsulate(new Uint8Array(result.enc), decode(a.secret));
  assert.ok(recovered.every((v, i) => v === new Uint8Array(result.sharedSecret)[i]));
});
test("should_preserve_wire_profile_when_inspecting_and_reject_malformed_bodies", async () => {
  const { evidence, repeated } = await import("../packages/crypto.ts");
  const e = await seal(a, b.device, "Olá");
  const proof = evidence(e, "sent");
  assert.deepEqual([proof.kem, proof.kdf, proof.aead], [0x647a, 1, 2]);
  assert.equal(proof.bytes, Buffer.byteLength(JSON.stringify(e)));
  assert.equal(proof.bodyBytes, 20);
  assert.equal(repeated([e.id], e), true);
  assert.equal(repeated([`${e.recipient}.${e.id}`], e), false);
  assert.equal(repeated([`${e.sender}.${e.id}`], e), true);
  for (const body of [`${"A".repeat(22)}==`, "%".repeat(24), Buffer.alloc(4113).toString("base64")])
    assert.equal(envelope.safeParse({ ...e, body }).success, false);
});
