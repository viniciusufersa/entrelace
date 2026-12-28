import { spawn } from "node:child_process";
import WebSocket from "ws";
import { once } from "node:events";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generate, seal, open, fingerprint, type Keys } from "../packages/crypto.ts";
import {
  accept,
  continues,
  extend,
  request as solicit,
  target,
  validAccept,
} from "../packages/consent.ts";
import { solve } from "../packages/work.ts";
import { freshCode, recoveryKeys } from "../packages/recovery.ts";
import type { Person } from "../packages/directory.ts";
const origin = "http://127.0.0.1:4287";
const path = join(mkdtempSync(join(tmpdir(), "entrelace-")), "test.sqlite");
let output = "";
async function start() {
  const child = spawn(process.execPath, ["apps/server/main.ts"], {
    env: { ...process.env, DB_PATH: path, PORT: "4287" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => {
    output += chunk;
  });
  child.stderr.on("data", (chunk) => {
    output += chunk;
  });
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("Servidor indisponível");
    }),
  ]);
  return child;
}
function post(route: string, input: unknown, key = "", source = origin) {
  return fetch(`${origin}/${route}`, {
    method: "POST",
    headers: { Origin: source, "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(input),
  });
}
const work = async () => solve((await (await post("challenge", {})).json()).challenge);
async function introduce(
  keys: Keys,
  key: string,
  input: { username: string } | { invite: string },
) {
  const subject = "invite" in input ? input.invite : input.username;
  const proof = await solicit(
    keys,
    await target("invite" in input ? "invite" : "username", subject),
    null,
  );
  return post("introduce", { ...input, proof }, key);
}
async function agree(owner: Keys, requester: Keys, person: Person, key: string) {
  assert(person.request);
  const proof = await accept(owner, requester.device, person.request, null);
  return post("decide", { id: person.id, peer: person.peer, action: "accept", proof }, key);
}
test("should_isolate_when_users_exchange_restart_replay_and_revoke", async (t) => {
  let child = await start();
  t.after(() => child.kill());
  const id = (prefix: string) => prefix + randomBytes(12).toString("hex").slice(0, 23);
  const a = await generate(id("p")),
    b = await generate(id("p"));
  const access = { alice: id("a"), bruno: id("a") };
  const password = randomBytes(24).toString("hex");
  const recovery = randomBytes(32).toString("base64");
  for (const { device } of [a, b])
    assert.equal(
      (
        await post("register", {
          device,
          password,
          recovery,
          access: device === a.device ? access.alice : access.bruno,
          alias: "",
          work: await work(),
        })
      ).status,
      200,
    );
  const login = async (name: keyof typeof access) =>
    (await (await post("login", { name: access[name], password })).json()).token;
  const alice = await login("alice"),
    bob = await login("bruno");
  const sample = await seal(a, b.device, "controle");
  for (const extra of [
    { members: [b.device.name, "cai"] },
    { attachment: { size: 1 } },
    { deviceId: "outro" },
  ])
    assert.equal((await post("send", { ...sample, ...extra }, alice)).status, 400);
  assert.equal((await post("send", { ...sample, body: "A".repeat(12001) }, alice)).status, 413);
  assert.deepEqual((await (await post("inbox", {}, bob)).json()).messages, []);
  async function connect(key: string) {
    const ws = new WebSocket("ws://127.0.0.1:4287/events", { origin });
    await once(ws, "open");
    ws.send(key);
    return ws;
  }
  const address = { name: b.device.name, prior: 0 };
  assert.equal((await post("identity", address, alice)).status, 404);
  assert.equal((await post("login", { name: b.device.name, password })).status, 401);
  assert.equal(
    (await post("send", await seal(a, b.device, "sem consentimento"), alice)).status,
    403,
  );
  const profile = (username: string, visible: boolean) =>
    post("preferences", { username, visible, alias: "Horizonte" }, bob);
  assert.equal((await profile("bruno", false)).status, 200);
  const ask = (username: string) => introduce(a, alice, { username });
  // Usuário oculto e inexistente têm a mesma resposta de um pedido entregue.
  assert.equal((await ask("bruno")).status, 200);
  assert.equal((await profile("bruno", true)).status, 200);
  assert.equal((await ask("brun")).status, 200);
  assert.equal((await post("lookup", { name: b.device.name }, alice)).status, 404);
  assert.equal((await post("directory", {})).status, 401);
  const forged = await solicit(b, await target("username", "bruno"), null);
  assert.equal((await post("introduce", { username: "bruno", proof: forged }, alice)).status, 403);
  const swapped = await solicit(a, await target("username", "outro"), null);
  assert.equal((await post("introduce", { username: "bruno", proof: swapped }, alice)).status, 403);
  assert.equal((await ask("bruno")).status, 200);
  const directory = async (key: string) => (await post("directory", {}, key)).json();
  assert.equal((await post("identity", address, alice)).status, 404);
  assert.deepEqual((await directory(alice)).peers, []);
  assert.equal("waiting" in (await directory(alice)), false);
  const incoming = (await directory(bob)).peers[0];
  assert.equal(incoming.status, "incoming");
  assert.equal((await agree(a, a, { ...incoming, peer: b.device.name }, alice)).status, 409);
  assert.equal((await post("send", await seal(a, b.device, "aguardando"), alice)).status, 403);
  assert.equal(
    (
      await post(
        "channel",
        {
          op: "reserve",
          peer: b.device.name,
          ticket: { sid: crypto.randomUUID(), id: crypto.randomUUID(), seq: 1, kind: "offer" },
        },
        alice,
      )
    ).status,
    403,
  );
  assert.equal(
    (await post("decide", { id: incoming.id, peer: a.device.name, action: "accept" }, bob)).status,
    400,
  );
  assert.equal((await agree(a, a, incoming, bob)).status, 403);
  assert.equal((await agree(b, a, incoming, bob)).status, 200);
  const [consented] = (await directory(alice)).peers;
  assert(await validAccept(consented.request, consented.accept, a.device, b.device));
  assert.equal(await validAccept(consented.request, consented.accept, b.device, a.device), false);
  assert.equal((await profile("outro", true)).status, 200);
  assert.equal(
    (await post("preferences", { username: "bruno", alias: "", visible: true }, alice)).status,
    409,
  );
  assert.equal(
    (await post("preferences", { username: "outro", visible: false, alias: "Lua" }, bob)).status,
    200,
  );
  assert.equal((await directory(alice)).peers[0].alias, "Lua");
  const record = await (await post("identity", address, alice)).json();
  assert.equal(record.event.version, 1);
  assert(!JSON.stringify(record).includes(access.bruno));
  assert(!JSON.stringify(await directory(alice)).includes(access.bruno));
  const invalid = await connect(randomBytes(32).toString("base64"));
  assert.equal((await once(invalid, "close"))[0], 4001);
  const first = await connect(bob);
  assert.equal(String((await once(first, "message"))[0]), "sync");
  first.close();
  await once(first, "close");
  const second = await connect(bob);
  assert.equal(String((await once(second, "message"))[0]), "sync");
  assert.equal((await post("inbox", {})).status, 401);
  assert.equal((await post("inbox", {}, bob, "https://invalid.example")).status, 403);
  const text = crypto.randomUUID();
  const e = await seal(a, b.device, text);
  assert.equal((await post("send", e, bob)).status, 403);
  assert.equal(
    (await post("send", { ...e, sig: (await seal(a, b.device, "outro")).sig }, alice)).status,
    403,
  );
  const notice = once(second, "message");
  const sent = await Promise.all([post("send", e, alice), post("send", e, alice)]);
  assert.deepEqual(sent.map((x) => x.status).sort(), [200, 409]);
  assert.equal(String((await notice)[0]), "sync");
  second.close();
  assert.equal((await post("send", e, alice)).status, 409);
  assert.equal((await post("ack", { id: e.id }, alice)).status, 404);
  assert.deepEqual((await (await post("inbox", {}, alice)).json()).messages, []);
  child.kill();
  await once(child, "exit");
  const db = new DatabaseSync(path, { readOnly: true });
  const dump = JSON.stringify(
    ["users", "queue"].map((table) => db.prepare(`SELECT * FROM ${table}`).all()),
  );
  db.close();
  for (const value of [a.secret, b.secret, a.sign, b.sign, text, password, recovery])
    assert.ok(!dump.includes(value));
  child = await start();
  assert.equal((await post("inbox", {}, bob)).status, 401);
  const renewed = await login("bruno");
  const res = await (await post("inbox", {}, renewed)).json();
  assert.equal(await open(b, a.device, res.messages[0]), text);
  assert.equal((await post("ack", { id: e.id }, renewed)).status, 200);
  assert.equal((await post("send", e, await login("alice"))).status, 409);
  const replacements = await Promise.all([login("bruno"), login("bruno")]);
  assert(replacements.every(Boolean));
  const status = await Promise.all(
    replacements.map(async (key) => (await post("inbox", {}, key)).status),
  );
  assert.deepEqual([...status].sort(), [200, 401]);
  assert.equal((await post("revoke", { password }, renewed)).status, 401);
  const active = replacements[status.indexOf(200)];
  const revocations = await Promise.all([
    post("revoke", { password }, active),
    post("revoke", { password }, active),
  ]);
  assert.deepEqual(revocations.map((r) => r.status).sort(), [200, 401]);
  assert.equal((await post("inbox", {}, active)).status, 401);
  assert.equal((await post("inbox", {}, renewed)).status, 401);
  assert.equal((await post("login", { name: access.bruno, password })).status, 401);
  const device = (await generate(b.device.name)).device;
  assert.equal(
    (await (await post("target", { name: access.bruno, code: recovery })).json()).route,
    b.device.name,
  );
  const update = {
    device,
    name: access.bruno,
    access: id("a"),
    password,
    code: recovery,
    recovery: randomBytes(32).toString("base64"),
  };
  assert.equal((await post("recover", { ...update, recovery })).status, 400);
  const attempts = await Promise.all([post("recover", update), post("recover", update)]);
  assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 401]);
  assert.equal((await post("recover", update)).status, 401);
  assert.equal((await post("login", { name: access.bruno, password })).status, 401);
  access.bruno = update.access;
  const recovered = await login("bruno");
  assert.ok(recovered);
  assert.equal((await directory(recovered)).visible, false);
  assert.equal((await directory(recovered)).peers[0].status, "changed");
  const self = await (await post("identity", address, recovered)).json();
  assert.equal(self.event.kind, "recover");
  assert.equal(self.event.version, 3);
  for (const value of [
    a.secret,
    b.secret,
    a.sign,
    b.sign,
    text,
    password,
    recovery,
    alice,
    bob,
    renewed,
    update.recovery,
  ])
    assert.ok(!output.includes(value), "Valor privado encontrado na saída do servidor");
});
test("should_consume_one_invitation_when_two_people_request_concurrently", async (t) => {
  const child = await start();
  t.after(() => child.kill());
  const id = (prefix: string) => prefix + randomBytes(12).toString("hex").slice(0, 23);
  async function participant() {
    const access = id("a"),
      password = randomBytes(16).toString("hex");
    const keys = await generate(id("p"));
    assert.equal(
      (
        await post("register", {
          device: keys.device,
          password,
          access,
          alias: "",
          work: await work(),
          recovery: randomBytes(32).toString("base64"),
        })
      ).status,
      200,
    );
    const key = (await (await post("login", { name: access, password })).json()).token;
    return { keys, key, access, password };
  }
  const owner = await participant(),
    a = await participant(),
    b = await participant();
  const issue = async () => (await (await post("issue", {}, owner.key)).json()).invite;
  const use = (invite: string, p = a) => introduce(p.keys, p.key, { invite });
  const first = await issue();
  assert.match(first, /^[\w-]{43}$/);
  assert.equal((await post("cancel", {}, owner.key)).status, 200);
  assert.equal((await use(first)).status, 404);
  const expired = await issue();
  const db = new DatabaseSync(path);
  assert(!JSON.stringify(db.prepare("SELECT * FROM invites").all()).includes(expired));
  db.prepare(
    "UPDATE invites SET expires=0 WHERE owner=(SELECT id FROM profiles WHERE route=?)",
  ).run(owner.keys.device.name);
  db.close();
  assert.equal((await use(expired)).status, 404);
  const active = await issue();
  assert.equal((await use(active, owner)).status, 404);
  const attempts = await Promise.all([use(active, a), use(active, b)]);
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 404]);
  const winner = attempts[0].ok ? a : b,
    other = winner === a ? b : a;
  const incoming = async () => (await (await post("directory", {}, owner.key)).json()).peers;
  const [request] = await incoming();
  assert.equal(request.peer, winner.keys.device.name);
  const decide = (action: string, id: string, peer: string) =>
    post("decide", { action, id, peer }, owner.key);
  assert.equal((await decide("decline", request.id, request.peer)).status, 200);
  assert.equal((await agree(owner.keys, winner.keys, request, owner.key)).status, 409);
  assert.equal((await use(active, other)).status, 404);
  const next = await issue();
  assert.equal((await use(next, winner)).status, 404);
  assert.equal((await use(next, other)).status, 200);
  const [accepted] = await incoming();
  assert.equal((await agree(owner.keys, other.keys, accepted, owner.key)).status, 200);
  const e = await seal(other.keys, owner.keys.device, "prova");
  assert.equal((await post("send", e, other.key)).status, 200);
  assert.equal((await decide("block", accepted.id, accepted.peer)).status, 200);
  assert.equal((await post("send", e, other.key)).status, 403);
  assert.deepEqual((await (await post("inbox", {}, owner.key)).json()).messages, []);
  assert.equal(
    (await post("identity", { name: owner.keys.device.name, prior: 0 }, other.key)).status,
    404,
  );
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await post("issue", {}, owner.key)).status);
  assert(statuses.includes(429));
  for (const value of [active, first, expired, next, owner.access, owner.key])
    assert(!output.includes(value));
});

test("should_prove_continuity_when_recovery_key_signs_the_replacement", async () => {
  const code = freshCode();
  const first = await recoveryKeys(code),
    second = await recoveryKeys(freshCode());
  assert(first.sign && first.anchor && second.sign && second.anchor);
  assert.deepEqual(await recoveryKeys(code), first);
  assert.notEqual(first.auth, first.anchor);
  assert(!code.includes(first.auth.slice(0, 20)));
  const route = "maria";
  const pins = await Promise.all(
    Array.from({ length: 3 }, async () => fingerprint((await generate(route)).device)),
  );
  const chain = [
    await extend(first.sign, route, pins[0], pins[1], second.anchor),
    await extend(second.sign, route, pins[1], pins[2], first.anchor),
  ];
  const pinned = { pin: pins[0], anchor: first.anchor };
  assert(await continues(route, chain, pinned, pins[2]));
  assert(await continues(route, chain, { pin: pins[1], anchor: second.anchor }, pins[2]));
  assert.equal(await continues("outra", chain, pinned, pins[2]), false);
  assert.equal(await continues(route, chain, { ...pinned, anchor: null }, pins[2]), false);
  assert.equal(await continues(route, chain, { ...pinned, anchor: second.anchor }, pins[2]), false);
  assert.equal(await continues(route, chain.slice(1), pinned, pins[2]), false);
  assert.equal(await continues(route, [], pinned, pins[0]), false);
  const legacy = randomBytes(32).toString("base64");
  assert.deepEqual(await recoveryKeys(legacy), { auth: legacy, sign: null, anchor: null });
});
