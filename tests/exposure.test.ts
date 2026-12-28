// Exposição sintética do estado local. Cada recusa vem acompanhada de um controle em que o mesmo
// procedimento abre a mensagem, para que a recusa não decorra do próprio ensaio.
import { test } from "node:test";
import assert from "node:assert/strict";
import { generate, fingerprint, decode } from "../packages/crypto.ts";
import type { Frame, Conversation } from "../packages/channel.ts";
import { participant } from "../apps/lab/mls/participant.ts";
import { generateParty, inbox, openFrom, sealTo } from "../packages/relay.ts";
import {
  clientStateDecoder,
  type ClientState,
} from "../apps/lab/mls/node_modules/ts-mls/dist/src/index.js";
async function pair() {
  const a = await generate("lara"),
    b = await generate("mara");
  const sid = crypto.randomUUID();
  const base = { sid, version: 1, phase: "waiting", seq: 0, epoch: 0 } as const;
  const left: Conversation = { ...base, peer: "mara", pin: await fingerprint(b.device) };
  const right: Conversation = { ...base, peer: "lara", pin: await fingerprint(a.device) };
  let seq = 0;
  const create = (kind: Frame["kind"]): Frame => ({
    sid,
    seq: ++seq,
    id: crypto.randomUUID(),
    v: 2,
    suite: 0xf00d,
    kind,
    data: "",
  });
  const client = (c: Conversation) =>
    c.peer === "mara" ? participant(a, b.device, c) : participant(b, a.device, c);
  const settle = () => {
    left.seq = right.seq = seq;
  };
  const offer = create("offer"),
    welcome = create("welcome");
  await (await client(left)).establish(offer);
  left.seq = 1;
  await (await client(right)).establish(welcome, offer);
  await (await client(left)).receive(welcome);
  settle();
  async function produce(from: Conversation, kind: "message" | "commit", text?: string) {
    const f = create(kind);
    await (await client(from)).send(f, text);
    return f;
  }
  async function deliver(from: Conversation, kind: "message" | "commit", text?: string) {
    const f = await produce(from, kind, text);
    await (await client(from === left ? right : left)).receive(f);
    settle();
    return f;
  }
  // Ajusta a posição para que só a biblioteca decida, sem a guarda de sequência do aplicativo.
  async function attempt(stolen: Conversation, f: Frame) {
    const c = structuredClone(stolen);
    c.seq = f.seq - 1;
    const result = await (await client(c)).receive(f);
    return { text: result?.text, state: c };
  }
  return { left, right, produce, deliver, attempt };
}
// Segredos simétricos e chaves privadas do estado, em hexadecimal.
function secrets(c: Conversation) {
  assert.ok(c.state);
  const state = clientStateDecoder(decode(c.state), 0)?.[0] as ClientState;
  const found = new Set<string>();
  const visit = (value: unknown) => {
    if (value instanceof Uint8Array) {
      if (value.length >= 12) found.add(Buffer.from(value).toString("hex"));
    } else if (value && typeof value === "object")
      for (const inner of value instanceof Map ? value.values() : Object.values(value))
        visit(inner);
  };
  visit([state.keySchedule, state.secretTree, state.privatePath]);
  assert.ok(found.size > 5);
  return found;
}
test("should_not_reopen_when_state_is_exposed_after_reading", async () => {
  const s = await pair();
  const before = structuredClone(s.right);
  const first = await s.deliver(s.left, "message", "primeira");
  const after = structuredClone(s.right);
  assert.equal((await s.attempt(before, first)).text, "primeira");
  await assert.rejects(s.attempt(after, first));
  await s.deliver(s.left, "commit");
  const later = structuredClone(s.right);
  await assert.rejects(s.attempt(later, first));
  // Nenhum segredo de grupo da época anterior permanece no estado seguinte.
  const old = clientStateDecoder(decode(before.state ?? ""), 0)?.[0] as ClientState;
  const remaining = secrets(later);
  for (const [name, value] of Object.entries(old.keySchedule))
    assert.equal(remaining.has(Buffer.from(value).toString("hex")), false, name);
});
test("should_lock_out_old_copy_when_exposed_side_renews", async () => {
  const s = await pair();
  const stolen = structuredClone(s.right);
  // Controle. Sem renovação a cópia acompanha a conversa.
  const seen = await s.deliver(s.left, "message", "antes");
  assert.equal((await s.attempt(stolen, seen)).text, "antes");
  const commit = await s.deliver(s.right, "commit");
  await assert.rejects(s.attempt(stolen, commit));
  const next = await s.deliver(s.left, "message", "depois");
  await assert.rejects(s.attempt(stolen, next));
  const known = secrets(stolen);
  // A chave de assinatura não muda no commit e fica fora desta comparação.
  for (const value of secrets(s.right)) assert.equal(known.has(value), false);
});
test("should_keep_following_when_only_the_other_side_renews", async () => {
  const s = await pair();
  const stolen = structuredClone(s.right);
  const commit = await s.deliver(s.left, "commit");
  const followed = (await s.attempt(stolen, commit)).state;
  const next = await s.deliver(s.left, "message", "ainda visível");
  assert.equal((await s.attempt(followed, next)).text, "ainda visível");
});
test("should_expose_history_until_rotation_when_v3_keys_leak", async () => {
  const a = await generateParty(),
    b = await generateParty(),
    renewed = await generateParty();
  const { box } = inbox(),
    next = inbox().box;
  const text = (value: string) => ({ id: crypto.randomUUID(), type: "text", text: value }) as const;
  const old = await sealTo(a, b.party, box, text("anterior"));
  const fresh = await sealTo(a, renewed.party, next, text("posterior"));
  // Sem forward secrecy por mensagem: a chave da relação abre tudo que foi selado para ela.
  const opened = await openFrom(b, box, old, a.party);
  assert.equal(opened.type === "text" && opened.text, "anterior");
  await assert.rejects(openFrom(b, next, fresh, a.party));
  await assert.rejects(openFrom(renewed, box, old, a.party));
  assert.equal((await openFrom(renewed, next, fresh, a.party)).type, "text");
});
