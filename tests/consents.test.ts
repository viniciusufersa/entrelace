import { test } from "node:test";
import assert from "node:assert/strict";
import { consents } from "../apps/web/consents.ts";
import { generate, fingerprint } from "../packages/crypto.ts";

test("should_reject_when_cached_consent_changes_peer_direction_or_device", async () => {
  const keys = await generate("ana");
  const { device } = await generate("bia");
  const id = crypto.randomUUID();
  const state = {
    keys,
    consents: [{ peer: "bia", id, pin: await fingerprint(device), outgoing: true }],
  };
  const policy = consents({ state } as unknown as Parameters<typeof consents>[0]);
  const person = {
    peer: "bia",
    id,
    alias: "Bia",
    outgoing: true,
    status: "accepted" as const,
    request: null,
    accept: null,
  };
  assert(await policy.keep(person, device));
  assert(policy.authorized(person));
  assert(!policy.authorized({ ...person, outgoing: false }));
  assert(!(await policy.keep({ ...person, outgoing: false }, device)));
  assert(!(await policy.keep({ ...person, peer: "ana" }, device)));
  assert(!(await policy.keep(person, (await generate("bia")).device)));
});
