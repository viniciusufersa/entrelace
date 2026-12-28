import { test } from "node:test";
import assert from "node:assert/strict";
import { bytes, encode } from "../packages/crypto.ts";
import { keyFor } from "../packages/vault.ts";

test("should_protect_vault_material_when_phrase_salt_or_context_changes", async () => {
  const salt = () => encode(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const firstSalt = salt();
  const phrase = crypto.randomUUID();
  const key = await keyFor(phrase, firstSalt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const params = { name: "AES-GCM", iv, additionalData: bytes("ana") };
  const encrypted = await crypto.subtle.encrypt(params, key, bytes("texto sintético"));
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey("raw", key));
  const same = await keyFor(phrase, firstSalt);
  assert.equal(
    new TextDecoder().decode(await crypto.subtle.decrypt(params, same, encrypted)),
    "texto sintético",
  );
  const otherSalt = await keyFor(phrase, salt());
  const otherPhrase = await keyFor(crypto.randomUUID(), firstSalt);
  await assert.rejects(crypto.subtle.decrypt(params, otherSalt, encrypted));
  await assert.rejects(crypto.subtle.decrypt(params, otherPhrase, encrypted));
  await assert.rejects(
    crypto.subtle.decrypt({ ...params, additionalData: bytes("bia") }, key, encrypted),
  );
});
