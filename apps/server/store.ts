import { privacy } from "./privacy.ts";
import { relay } from "./relay.ts";
import type { IdentityEvent } from "../../packages/transparency.ts";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { z } from "zod";
import type { Continuity } from "../../packages/consent.ts";
import type { Action, Frame, View } from "../../packages/channel.ts";
import { DatabaseSync } from "node:sqlite";
import type { Envelope, Identity, reportInput } from "../../packages/schema.ts";
const path = process.env.DB_PATH ?? "entrelace.sqlite";
const db = new DatabaseSync(path);
db.prepare("ATTACH DATABASE ? AS witness").run(
  path === ":memory:" ? path : `${path}.witness.sqlite`,
);
db.function("recordDigest", (value) => createHash("sha256").update(String(value)).digest("hex"));
db.exec(`PRAGMA journal_mode=WAL;
PRAGMA secure_delete=ON;
CREATE TABLE IF NOT EXISTS channel(a TEXT,b TEXT,record TEXT NOT NULL,PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY,device TEXT,salt TEXT,digest TEXT,recovery TEXT);
CREATE TABLE IF NOT EXISTS queue(id TEXT PRIMARY KEY,src TEXT,dst TEXT,data TEXT,created INTEGER);
CREATE INDEX IF NOT EXISTS destination ON queue(dst);
CREATE INDEX IF NOT EXISTS source ON queue(src);`);
db.function("publicPin", (raw) => {
  if (!raw) return null;
  const d: Identity | null = JSON.parse(String(raw));
  return d
    ? createHash("sha256")
        .update(JSON.stringify(["entrelace/1/device", d.name, d.kem, d.verify]))
        .digest("base64")
    : null;
});
db.exec(`BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS witness.head(a TEXT,b TEXT,sid TEXT,digest TEXT,PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS witnessed(version INTEGER PRIMARY KEY);
INSERT OR IGNORE INTO witness.head SELECT a,b,json_extract(record,'$.sid'),recordDigest(record) FROM channel WHERE NOT EXISTS(SELECT 1 FROM witnessed);
INSERT OR IGNORE INTO witnessed VALUES(1);
CREATE TABLE IF NOT EXISTS identity_log(name TEXT NOT NULL,version INTEGER NOT NULL,kind TEXT NOT NULL,pin TEXT,PRIMARY KEY(name,version));
INSERT OR IGNORE INTO identity_log SELECT name,1,CASE WHEN publicPin(device) IS NULL THEN 'revoke' ELSE 'initial' END,publicPin(device) FROM users;
CREATE TRIGGER IF NOT EXISTS log_register AFTER INSERT ON users BEGIN
 INSERT INTO identity_log VALUES(NEW.name,1,'register',publicPin(NEW.device));
END;
CREATE TRIGGER IF NOT EXISTS log_replace AFTER UPDATE OF device ON users BEGIN
 INSERT INTO identity_log SELECT NEW.name,MAX(version)+1,CASE WHEN publicPin(NEW.device) IS NULL THEN 'revoke' ELSE 'recover' END,publicPin(NEW.device) FROM identity_log WHERE name=NEW.name;
END;
CREATE TRIGGER IF NOT EXISTS immutable_identity BEFORE UPDATE ON identity_log BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TABLE IF NOT EXISTS erased(name TEXT PRIMARY KEY);
DROP TRIGGER IF EXISTS retain_identity;
CREATE TRIGGER retain_identity BEFORE DELETE ON identity_log WHEN NOT EXISTS(SELECT 1 FROM erased WHERE name=OLD.name) BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TABLE IF NOT EXISTS continuity(name TEXT NOT NULL,version INTEGER NOT NULL,record TEXT NOT NULL,PRIMARY KEY(name,version));
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,subject TEXT NOT NULL,category TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
COMMIT;`);
function pepper() {
  if (path === ":memory:") return randomBytes(32);
  const file = `${path}.pepper`;
  if (!existsSync(file)) writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 });
  return readFileSync(file);
}
export const people = privacy(db, pepper());
export const boxes = relay(db);
// Hora cheia. A ordem de entrega vem do rowid.
const coarse = () => Math.floor(Date.now() / 3600000) * 3600000;
export function blockChannel(name: string, peer: string) {
  const current = listChannels(name).find((c) => c.peer === peer);
  if (current && !current.closed && !transition(name, { op: "close", peer, sid: current.sid }))
    throw Error("Não foi possível encerrar.");
}
export function identityEvents(name: string) {
  return db
    .prepare("SELECT version,kind,pin FROM identity_log WHERE name=? ORDER BY version")
    .all(name) as IdentityEvent[];
}
export function continuityOf(name: string): Continuity[] {
  return db
    .prepare("SELECT record FROM continuity WHERE name=? ORDER BY version DESC LIMIT 20")
    .all(name)
    .map((row) => JSON.parse(String(row.record)))
    .reverse();
}
export function lastPin(name: string) {
  const row = db
    .prepare(
      "SELECT pin FROM identity_log WHERE name=? AND pin IS NOT NULL ORDER BY version DESC LIMIT 1",
    )
    .get(name);
  return row ? String(row.pin) : null;
}
export function changePassword(name: string, salt: string, digest: string) {
  db.prepare("UPDATE users SET salt=?,digest=? WHERE name=?").run(salt, digest, name);
}
export function report(input: z.infer<typeof reportInput>) {
  const { peer, category, note, excerpts } = input;
  db.prepare("INSERT INTO reports VALUES(?,?,?,?,?)").run(
    randomUUID(),
    peer,
    category,
    JSON.stringify({ note, excerpts }),
    Math.floor(Date.now() / 86400000) * 86400000,
  );
}
// Exclusão integral. Restam digests com chave que impedem reuso de rota, acesso e usuário.
export function erase(name: string) {
  return people.atomic(() => {
    const peers = db
      .prepare("SELECT a,b FROM relations WHERE a=? OR b=?")
      .all(name, name)
      .map((r) => String(r.a === name ? r.b : r.a));
    people.forget(name);
    db.prepare("DELETE FROM queue WHERE src=? OR dst=?").run(name, name);
    db.prepare("DELETE FROM channel WHERE a=? OR b=?").run(name, name);
    db.prepare("DELETE FROM witness.head WHERE a=? OR b=?").run(name, name);
    db.prepare("DELETE FROM continuity WHERE name=?").run(name);
    db.prepare("DELETE FROM users WHERE name=?").run(name);
    db.prepare("INSERT INTO erased VALUES(?)").run(name);
    db.prepare("DELETE FROM identity_log WHERE name=?").run(name);
    db.prepare("DELETE FROM erased WHERE name=?").run(name);
    return peers;
  });
}
export function summary(name: string) {
  const count = (sql: string) => Number(db.prepare(sql).get(name, name)?.n);
  return {
    profile: db
      .prepare("SELECT id,route,access,alias,username,visible FROM profiles WHERE route=?")
      .get(name),
    device: account(name)?.device,
    identityEvents: identityEvents(name),
    continuity: continuityOf(name),
    relations: db
      .prepare(
        "SELECT CASE WHEN a=? THEN b ELSE a END peer,status,expires FROM relations WHERE (a=? OR b=?) AND NOT (status='pending' AND initiator=?)",
      )
      .all(name, name, name, name),
    pendingEnvelopes: count("SELECT count(*) n FROM queue WHERE src=? OR dst=?"),
    channels: count("SELECT count(*) n FROM channel WHERE a=? OR b=?"),
  };
}
export function account(name: string) {
  const row = db.prepare("SELECT * FROM users WHERE name=?").get(name) as
    | Record<string, string>
    | undefined;
  if (row)
    return {
      ...row,
      salt: row.salt,
      digest: row.digest,
      recovery: row.recovery,
      device: JSON.parse(row.device) as Identity | null,
    };
}
export function create(
  device: Identity,
  salt: string,
  digest: string,
  recovery: string,
  access = device.name,
  alias = "",
) {
  return people.atomic(() => {
    if (people.route(access) || people.retired(device.name) || people.retired(access)) return false;
    const created = db
      .prepare("INSERT OR IGNORE INTO users VALUES(?,?,?,?,?)")
      .run(device.name, JSON.stringify(device), salt, digest, recovery).changes;
    if (created) people.add(device.name, access, alias);
    return !!created;
  });
}
export function replace(
  name: string,
  device: Identity | null,
  salt: string,
  digest: string,
  recovery: string,
  access?: string,
  proof?: Continuity,
) {
  db.exec("BEGIN IMMEDIATE");
  try {
    people.reset(name, access);
    db.prepare("UPDATE users SET device=?,salt=?,digest=?,recovery=? WHERE name=?").run(
      JSON.stringify(device),
      salt,
      digest,
      recovery,
      name,
    );
    if (proof)
      db.prepare(
        "INSERT INTO continuity SELECT ?,MAX(version),? FROM identity_log WHERE name=?",
      ).run(name, JSON.stringify(proof), name);
    db.prepare("DELETE FROM queue WHERE src=? OR dst=?").run(name, name);
    for (const c of listChannels(name))
      if (!c.closed) transition(name, { op: "close", peer: c.peer, sid: c.sid });
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function enqueue(e: Envelope) {
  if (activeChannel(e.from, e.to)) return false;
  const n = db
    .prepare("SELECT count(*) AS n FROM queue WHERE dst=? AND data IS NOT NULL")
    .get(e.to);
  if (Number(n?.n) >= 300) return false;
  return !!db
    .prepare("INSERT OR IGNORE INTO queue VALUES(?,?,?,?,?)")
    .run(e.id, e.from, e.to, JSON.stringify(e), coarse()).changes;
}
export function acknowledge(id: string, name: string) {
  const src = db.prepare("SELECT src FROM queue WHERE id=? AND dst=?").get(id, name)?.src;
  if (typeof src !== "string" || !people.accepted(name, src)) return;
  return db
    .prepare("UPDATE queue SET data=NULL WHERE id=? AND dst=? AND data IS NOT NULL RETURNING src")
    .get(id, name)?.src as string | undefined;
}
export function inbox(name: string) {
  return {
    messages: db
      .prepare("SELECT data FROM queue WHERE dst=? AND data IS NOT NULL ORDER BY created,rowid")
      .all(name)
      .map((r) => JSON.parse(String(r.data))),
    receipts: db
      .prepare("SELECT id FROM queue WHERE src=? AND data IS NULL")
      .all(name)
      .map((r) => r.id),
  };
}
export function expire() {
  people.expire();
  boxes.expire();
  db.prepare("DELETE FROM queue WHERE created<?").run(Date.now() - 7 * 86400000);
  db.prepare("DELETE FROM reports WHERE created<?").run(Date.now() - 30 * 86400000);
}
type Row = {
  sid: string;
  seq: number;
  owner: string;
  closed: boolean;
  lock?: View["lock"];
  queue: Frame[];
  to: string;
  last: [string | null, string | null];
  digest: [string | null, string | null];
};
function pair(name: string, peer: string) {
  return [name, peer].sort();
}
function read(name: string, peer: string): Row | undefined {
  const record = db
    .prepare("SELECT record FROM channel WHERE a=? AND b=?")
    .get(...pair(name, peer))?.record;
  if (record) return JSON.parse(String(record));
}
function consistent(a: string, b: string) {
  const record = db.prepare("SELECT record FROM channel WHERE a=? AND b=?").get(a, b);
  const ref = db.prepare("SELECT digest FROM witness.head WHERE a=? AND b=?").get(a, b);
  return record
    ? ref?.digest === createHash("sha256").update(String(record.record)).digest("hex")
    : !ref;
}
function activeChannel(name: string, peer: string) {
  const [a, b] = pair(name, peer);
  return !consistent(a, b) || read(name, peer)?.closed === false;
}
function listChannels(name: string): View[] {
  return db
    .prepare(
      "SELECT a,b,record,sid FROM channel FULL OUTER JOIN witness.head USING(a,b) WHERE a=? OR b=?",
    )
    .all(name, name)
    .map((row) => {
      if (!consistent(String(row.a), String(row.b)))
        return {
          peer: String(row.a === name ? row.b : row.a),
          sid: String(row.sid ?? JSON.parse(String(row.record)).sid),
          owner: name,
          closed: false,
          seq: 0,
          received: 0,
          incoming: [],
          diverged: true,
        };
      const c: Row = JSON.parse(String(row.record));
      const incoming = c.to === name ? c.queue : [];
      return {
        peer: String(row.a === name ? row.b : row.a),
        sid: c.sid,
        owner: c.owner,
        closed: c.closed,
        seq: c.seq,
        lock: c.lock,
        last: c.last[row.a === name ? 0 : 1] ?? undefined,
        received: c.seq - (c.to === name ? 0 : c.queue.length),
        incoming,
      };
    });
}
export function channel(name: string, input: Action) {
  if (input.op === "list") return listChannels(name);
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = transition(name, input);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function transition(name: string, input: Action) {
  if (input.op === "list") return listChannels(name);
  const { peer } = input;
  if (peer === name) return false;
  const [a, b] = pair(name, peer);
  const intact = consistent(a, b);
  if (!intact && input.op !== "close") return false;
  let c = read(name, peer);
  if (!intact && input.op === "close") {
    const sid =
      db.prepare("SELECT sid FROM witness.head WHERE a=? AND b=?").get(a, b)?.sid ?? c?.sid;
    if (sid !== input.sid) return false;
    c = {
      sid: input.sid,
      seq: 0,
      owner: name,
      closed: true,
      to: peer,
      last: [null, null],
      digest: [null, null],
      queue: [],
    };
  }
  if (input.op === "reserve" && input.ticket.kind === "offer") {
    if (c && (!c.closed || c.sid === input.ticket.sid)) return false;
    c = {
      sid: input.ticket.sid,
      seq: 0,
      owner: name,
      closed: false,
      to: peer,
      last: [null, null],
      digest: [null, null],
      queue: [],
    };
  }
  if (!c) return false;
  const index = a === name ? 0 : 1;
  if (input.op === "close") {
    if (c.sid !== input.sid) return false;
    c.closed = true;
    c.queue = [];
    delete c.lock;
  } else {
    if (c.closed || !account(peer)?.device) return false;
    if (input.op === "reserve") {
      const t = input.ticket;
      if (
        c.last.includes(t.id) ||
        c.lock ||
        c.sid !== t.sid ||
        t.seq !== c.seq + 1 ||
        c.queue.length >= 64 ||
        (c.queue.length && c.to === name && t.kind !== "welcome")
      )
        return false;
      if (
        c.seq === 0
          ? t.kind !== "offer"
          : c.seq === 1
            ? t.kind !== "welcome" || c.owner === name
            : !["commit", "message"].includes(t.kind)
      )
        return false;
      c.lock = { writer: name, ticket: t };
    } else if (input.op === "publish") {
      const f = input.frame;
      if (f.sid !== c.sid) return false;
      const digest = createHash("sha256").update(JSON.stringify(f)).digest("hex");
      if (c.last[index] === f.id) return c.digest[index] === digest;
      const t = c.lock?.ticket;
      if (!t || c.lock?.writer !== name || t.id !== f.id || t.seq !== f.seq || t.kind !== f.kind)
        return false;
      if (!!f.binding !== ["offer", "welcome"].includes(f.kind)) return false;
      if (f.binding && (f.binding.from !== name || f.binding.to !== peer)) return false;
      if (f.kind === "welcome") c.queue = [];
      c.seq = f.seq;
      c.last[index] = f.id;
      c.digest[index] = digest;
      c.queue.push(f);
      c.to = peer;
      delete c.lock;
    } else {
      if (
        c.sid !== input.sid ||
        c.to !== name ||
        c.queue[0]?.id !== input.id ||
        c.queue[0]?.seq !== input.seq
      )
        return false;
      c.queue.shift();
    }
  }
  db.prepare(
    "INSERT INTO channel VALUES(?,?,?) ON CONFLICT(a,b) DO UPDATE SET record=excluded.record",
  ).run(a, b, JSON.stringify(c));
  db.prepare(
    "INSERT INTO witness.head VALUES(?,?,?,recordDigest(?)) ON CONFLICT(a,b) DO UPDATE SET sid=excluded.sid,digest=excluded.digest",
  ).run(a, b, c.sid, JSON.stringify(c));
  return true;
}
