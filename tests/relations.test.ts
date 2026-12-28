import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { relay as storage } from "../apps/server/relay.ts";
import { relations, Missing, type Relay } from "../apps/web/relations.ts";
import { generateParty, inbox, operation, readInvitation, sealTo } from "../packages/relay.ts";
import type { Message, State, vault } from "../packages/vault.ts";
type Box = Awaited<ReturnType<typeof vault>>;
// Cofre em memória e servidor real de caixas sobre SQLite em memória.
function world() {
  const db = new DatabaseSync(":memory:");
  const server = storage(db);
  const net = { down: false, lose: false, tamper: (x: object) => x };
  const call: Relay = async (input) => {
    if (net.down) throw Error("sem rede");
    const work = { challenge: "teste", nonce: 0 };
    const op = operation.parse(input.op === "create" ? { ...input, work } : input);
    const result = server.handle(op);
    if (!result) throw new Missing();
    if (net.lose && op.op === "put") throw Error("resposta perdida");
    return net.tamper(JSON.parse(JSON.stringify(result)));
  };
  function person() {
    const state = { messages: [] as Message[], relations: [] } as unknown as State;
    let saves = 0;
    const box = {
      state,
      save: async () => {
        saves++;
        JSON.stringify(state);
      },
      interrupted: false,
      erase: async () => undefined,
    } as Box;
    const api = relations(
      box,
      call,
      () => false,
      () => {},
    );
    return {
      ...api,
      state,
      saves: () => saves,
      texts: () => state.messages.map((m) => `${m.status}:${m.text}`),
      one: () => {
        const [r] = api.all();
        assert(r);
        return r;
      },
    };
  }
  return { db, net, person, server };
}
async function connected() {
  const w = world();
  const a = w.person(),
    b = w.person();
  const code = await a.offer("Sol");
  await b.join(code, "Lua");
  await a.sync();
  const [candidate] = a.one().candidates;
  assert.equal(candidate.alias, "Lua");
  await a.agree(a.one().id, candidate);
  await b.sync();
  assert.equal(b.one().phase, "active");
  assert.equal(b.one().peerAlias, "Sol");
  return { ...w, a, b, code };
}
test("should_exchange_when_invited_and_continue_when_keys_rotate_with_messages_in_flight", async () => {
  const { a, b, net, db } = await connected();
  const from = a.one().id,
    to = b.one().id;
  await a.send(from, "um");
  await b.send(to, "dois");
  // Mensagem em trânsito, cifrada para as chaves antigas, chega depois da renovação.
  await a.rotate(from);
  await assert.rejects(a.rotate(from), /andamento/);
  await a.send(from, "três");
  await a.sync();
  await b.sync();
  assert.deepEqual(a.texts(), ["Enviada:um", "Enviada:três", "Recebida:dois"]);
  assert.deepEqual(b.texts(), ["Enviada:dois", "Recebida:um", "Recebida:três"]);
  assert.equal(b.one().pins.length, 2);
  assert.equal(b.one().pins.at(-1), a.one().ownPins.at(-1));
  await b.send(to, "quatro");
  await a.sync();
  await a.sync();
  assert.equal(a.one().previous, undefined);
  assert.equal(a.texts().at(-1), "Recebida:quatro");
  // Renovação simultânea dos dois lados.
  await a.rotate(from);
  await b.rotate(to);
  for (let i = 0; i < 2; i++) for (const p of [a, b]) await p.sync();
  await a.send(from, "cinco");
  await b.send(to, "seis");
  for (let i = 0; i < 3; i++) for (const p of [a, b]) await p.sync();
  assert.equal(b.texts().at(-1), "Recebida:cinco");
  assert.equal(a.texts().at(-1), "Recebida:seis");
  assert.equal(db.prepare("SELECT count(*) n FROM mailbox").get()?.n, 2);
  // Resposta perdida gera reenvio do mesmo envelope sem duplicar no destino.
  net.lose = true;
  await assert.rejects(a.send(from, "sete"));
  assert.equal(a.texts().at(-1), "Pendente:sete");
  net.lose = false;
  await a.sync();
  await b.sync();
  assert.equal(a.texts().at(-1), "Enviada:sete");
  assert.equal(b.texts().filter((t) => t.endsWith("sete")).length, 1);
  assert(b.state.messages.every((m) => !m.relay?.gap));
});
test("should_use_unlinkable_identities_when_one_person_has_two_relations", async () => {
  const w = world();
  const [a, b, c] = [w.person(), w.person(), w.person()];
  for (const p of [b, c]) {
    await p.join(await a.offer(p === b ? "Sol" : "Mar"), "");
    await a.sync();
    const r = a.all().find((x) => x.candidates.length);
    assert(r);
    await a.agree(r.id, r.candidates[0]);
    await p.sync();
  }
  const seen = [b, c].map((p) => {
    const { peer, grant, peerAlias } = p.one();
    assert(peer && grant);
    return [peer.kem, peer.verify, peer.pq, grant.box, grant.write, peerAlias];
  });
  assert.equal(new Set(seen.flat()).size, 12);
});
test("should_block_when_server_swaps_keys_omits_or_forges_messages", async () => {
  const w = world();
  const a = w.person(),
    b = w.person();
  const code = await a.offer("");
  const other = await generateParty();
  w.net.tamper = (x) => ("bundle" in x ? { bundle: other.party } : x);
  await assert.rejects(b.join(code, ""), /não correspondem/);
  assert.deepEqual(b.all(), []);
  w.net.tamper = (x) => x;

  const { a: c, b: d, db, server } = await connected();
  const id = c.one().id;
  for (const text of ["um", "dois", "três"]) await c.send(id, text);
  const rows = db.prepare("SELECT box,seq FROM parcel ORDER BY seq").all();
  assert.equal(rows.length, 3);
  db.prepare("DELETE FROM parcel WHERE seq=?").run(Number(rows[1].seq));
  await d.sync();
  assert.deepEqual(d.texts(), ["Recebida:um", "Recebida:três"]);
  assert.deepEqual(
    d.state.messages.map((m) => m.relay?.gap),
    [false, true],
  );
  // Um terceiro com a capacidade de escrita não consegue falar pelo contato.
  const { grant, peer } = c.one();
  assert(grant && peer);
  const forged = await sealTo(other, peer, grant.box, {
    id: crypto.randomUUID(),
    type: "text",
    text: "falsa",
    n: 4,
  });
  assert(server.handle(operation.parse({ op: "put", ...grant, data: forged })));
  const saved = d.texts().length;
  await c.send(id, "quatro");
  await d.sync();
  assert.equal(d.texts().length, saved + 1);
});
test("should_consume_invitation_when_accepted_and_refuse_reuse", async () => {
  const { a, person, code } = await connected();
  const late = person();
  await assert.rejects(late.join(code, ""), /indisponível/);
  await assert.rejects(a.join(code, ""), /já foi usado/);
  const pending = await a.offer("");
  const open = a.all().find((r) => r.phase === "offered");
  assert(open);
  await a.cancel(open.id);
  await assert.rejects(late.join(pending, ""), /indisponível/);
});
test("should_erase_keys_when_relation_ends_or_is_blocked", async () => {
  for (const notify of [true, false]) {
    const { a, b, db } = await connected();
    await a.end(a.one().id, notify);
    const ended = a.one();
    assert.equal(ended.phase, "closed");
    for (const field of ["keys", "inbox", "previous", "grant"] as const)
      assert.equal(ended[field], undefined);
    await b.sync();
    if (notify) assert.equal(b.one().reason, "remote");
    else {
      assert.equal(b.one().phase, "active");
      await b.send(b.one().id, "sem destino");
      assert.equal(b.one().reason, "unreachable");
      assert.equal(b.texts().at(-1), "Pendente:sem destino");
    }
    assert.equal(b.one().keys, undefined);
    await a.sync();
    assert.equal(db.prepare("SELECT count(*) n FROM mailbox").get()?.n, 0);
  }
});
test("should_resume_when_restored_from_encrypted_copy_after_device_loss", async () => {
  const { a, b, person } = await connected();
  const phrase = crypto.randomUUID();
  const file = await a.backup(phrase);
  assert(!file.includes(a.one().keys?.secret ?? "ausente"));
  const replacement = person();
  await assert.rejects(replacement.restore(file, `${phrase}x`), /frase incorreta/);
  assert.equal(await replacement.restore(file, phrase), 1);
  assert.equal(await replacement.restore(file, phrase), 0);
  const id = replacement.one().id;
  await replacement.rotate(id);
  await replacement.send(id, "de volta");
  await b.sync();
  assert.equal(b.texts().at(-1), "Recebida:de volta");
  await b.send(b.one().id, "bem-vindo");
  await replacement.sync();
  assert.equal(replacement.texts().at(-1), "Recebida:bem-vindo");
  // O aparelho perdido deixa de receber depois da renovação.
  await a.sync();
  assert(!a.texts().includes("Recebida:bem-vindo"));
});
test("should_keep_pending_when_network_fails_during_each_step", async () => {
  const w = world();
  const a = w.person(),
    b = w.person();
  w.net.down = true;
  await assert.rejects(a.offer("Sol"));
  w.net.down = false;
  await a.sync();
  const { invite } = a.one();
  assert(invite && readInvitation(invite));
  w.net.lose = true;
  await assert.rejects(b.join(invite, ""));
  w.net.lose = false;
  await b.sync();
  await a.sync();
  assert.equal(a.one().candidates.length, 1);
  w.net.down = true;
  await assert.rejects(a.agree(a.one().id, a.one().candidates[0]));
  w.net.down = false;
  await a.sync();
  await b.sync();
  assert.equal(b.one().phase, "active");
  await b.send(b.one().id, "ok");
  await a.sync();
  assert.deepEqual(a.texts(), ["Recebida:ok"]);
});
test("should_ignore_garbage_when_invitation_leaks", async () => {
  const w = world();
  const a = w.person();
  const { target } = readInvitation(await a.offer(""));
  const [x, y] = [await generateParty(), await generateParty()];
  const own = a.one().keys?.party;
  assert(own);
  const send = (data: unknown) =>
    assert(w.server.handle(operation.parse({ op: "put", ...target, data })));
  send(await sealTo(x, y.party, target.box, { id: crypto.randomUUID(), type: "close" }));
  send(await sealTo(x, own, target.box, { id: crypto.randomUUID(), type: "close" }));
  const { box, write } = inbox();
  for (let i = 0; i < 7; i++)
    send(
      await sealTo(x, own, target.box, {
        id: crypto.randomUUID(),
        type: "request",
        party: x.party,
        reply: { box, write },
        alias: "",
      }),
    );
  // Pedido que afirma ser de outra identidade sem possuir as chaves dela.
  send(
    await sealTo(x, own, target.box, {
      id: crypto.randomUUID(),
      type: "request",
      party: y.party,
      reply: { box, write },
      alias: "impostor",
    }),
  );
  await a.sync();
  assert.equal(a.one().candidates.length, 5);
  assert(a.one().candidates.every((c) => c.alias !== "impostor"));
});
