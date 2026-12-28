// Compara o que um operador consegue ler no banco após a mesma troca em três perfis.
// Uso: node research/observer.ts [arquivo.json]. Banco temporário e identidades sintéticas.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { accept, request, target } from "../packages/consent.ts";
import { generate, seal } from "../packages/crypto.ts";
import { version } from "../packages/version.ts";
import { generateParty, inbox, sealTo } from "../packages/relay.ts";
import { solve } from "../packages/work.ts";
const port = "4293";
const origin = `http://127.0.0.1:${port}`;
const path = join(mkdtempSync(join(tmpdir(), "observer-")), "demo.sqlite");
const server = spawn(process.execPath, ["apps/server/main.ts"], {
  env: { ...process.env, DB_PATH: path, PORT: port },
  stdio: ["ignore", "pipe", "ignore"],
});
await once(server.stdout, "data");
async function post(route: string, input: unknown, key?: string) {
  const response = await fetch(`${origin}/${route}`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw Error(`${route} ${response.status}`);
  return response.json();
}
const id = (prefix: string) => prefix + randomBytes(12).toString("hex").slice(0, 23);
const work = async () => solve((await post("challenge", {})).challenge);
async function person() {
  const access = id("a"),
    password = randomBytes(12).toString("hex"),
    keys = await generate(id("p"));
  const recovery = randomBytes(32).toString("base64");
  await post("register", {
    device: keys.device,
    password,
    access,
    alias: "",
    recovery,
    work: await work(),
  });
  return { keys, key: String((await post("login", { name: access, password })).token) };
}
const texts = [1, 40, 200, 900, 1800].map((n) => "x".repeat(n));
try {
  const [a, b] = [await person(), await person()];
  const { invite } = await post("issue", {}, b.key);
  const proof = await request(a.keys, await target("invite", invite), null);
  await post("introduce", { invite, proof }, a.key);
  const [incoming] = (await post("directory", {}, b.key)).peers;
  await post(
    "decide",
    {
      id: incoming.id,
      peer: incoming.peer,
      action: "accept",
      proof: await accept(b.keys, a.keys.device, incoming.request, null),
    },
    b.key,
  );
  for (const text of texts) await post("send", await seal(a.keys, b.keys.device, text), a.key);
  const related = () => {
    const view = new DatabaseSync(path, { readOnly: true });
    const n = Number(view.prepare("SELECT count(*) n FROM relations").get()?.n);
    view.close();
    return n;
  };
  const before = related();
  const [from, to] = [await generateParty(), await generateParty()];
  const box = inbox();
  await post("relay", { op: "create", ...box, bundle: null, work: await work() });
  for (const text of texts)
    await post("relay", {
      op: "put",
      box: box.box,
      write: box.write,
      data: await sealTo(from, to.party, box.box, { id: crypto.randomUUID(), type: "text", text }),
    });
  const db = new DatabaseSync(path, { readOnly: true });
  const legacy = db.prepare("SELECT src,dst,length(data) size,created FROM queue").all();
  const relayed = db.prepare("SELECT length(data) size,day FROM parcel").all();
  const everything = JSON.stringify([
    db.prepare("SELECT * FROM parcel").all(),
    db.prepare("SELECT * FROM mailbox").all(),
  ]);
  const columns = Object.fromEntries(
    ["queue", "relations", "mailbox", "parcel"].map((table) => [
      table,
      db
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((column) => String(column.name)),
    ]),
  );
  db.close();
  const distinct = (rows: Record<string, unknown>[], key: string) =>
    new Set(rows.map((r) => r[key])).size;
  const accounts = [a.keys.device.name, b.keys.device.name];
  const result = {
    version,
    lengths: texts.map((t) => t.length),
    storedColumns: columns,
    scope: "Banco sintético. O inventário não mede observação de rede ou memória.",
    hpkeV1: {
      rowsNamingBothAccounts: legacy.filter(
        (r) => accounts.includes(String(r.src)) && accounts.includes(String(r.dst)),
      ).length,
      distinctSizes: distinct(legacy, "size"),
      timesOnFullHour: legacy.every((r) => Number(r.created) % 3600000 === 0),
      relationRows: before,
    },
    relayV3: {
      rowsNamingAnyAccount: accounts.filter((name) => everything.includes(name)).length,
      distinctSizes: distinct(relayed, "size"),
      timesHoldOnlyDay: relayed.every((r) => Number(r.day) < 100000),
      relationRowsAdded: related() - before,
      messagesPerBoxVisible: relayed.length,
    },
  };
  const output = JSON.stringify(result, null, 2);
  if (process.argv[2]) writeFileSync(process.argv[2], `${output}\n`);
  console.log(output);
} finally {
  server.kill();
}
