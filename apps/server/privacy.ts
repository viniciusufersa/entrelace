import type { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import type { z } from "zod";
import type { preferences } from "../../packages/schema.ts";
import type { decision, introduction } from "../../packages/directory.ts";
import { createHmac } from "node:crypto";
import { hash } from "./auth.ts";

const day = 86400000;
const maxPending = 30;
const maxContacts = 200;
const parsed = (value: unknown) => (value ? JSON.parse(String(value)) : null);
export function privacy(db: DatabaseSync, pepper: Buffer) {
  db.exec(`CREATE TABLE IF NOT EXISTS profiles(id TEXT PRIMARY KEY,route TEXT UNIQUE NOT NULL,access TEXT UNIQUE NOT NULL,alias TEXT NOT NULL,username TEXT UNIQUE,visible INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS retired(digest TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS invites(digest TEXT PRIMARY KEY,owner TEXT UNIQUE,expires INTEGER);
 CREATE TABLE IF NOT EXISTS relations(a TEXT,b TEXT,id TEXT UNIQUE,initiator TEXT,status TEXT,expires INTEGER,PRIMARY KEY(a,b));
 CREATE INDEX IF NOT EXISTS by_recipient ON relations(b);
 `);
  const add = (route: string, access: string, alias: string) =>
    db
      .prepare("INSERT INTO profiles(id,route,access,alias) VALUES(?,?,?,?)")
      .run(randomUUID(), route, access, alias);
  const keyed = (value: string) => createHmac("sha256", pepper).update(value).digest("base64");
  // Entradas anteriores à 0.8 usam SHA-256 simples. As novas dependem de uma chave fora do banco.
  const retired = (value: string) =>
    !!db.prepare("SELECT 1 FROM retired WHERE digest IN (?,?)").get(hash(value), keyed(value));
  const retire = (value: string) =>
    db.prepare("INSERT OR IGNORE INTO retired VALUES(?)").run(keyed(value));
  db.exec("CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY,value TEXT)");
  db.prepare("INSERT OR IGNORE INTO settings VALUES('reservation',?)").run(keyed("reservation"));
  if (
    db.prepare("SELECT value FROM settings WHERE name='reservation'").get()?.value !==
    keyed("reservation")
  )
    throw Error("Chave de reservas ausente ou divergente. Restaure o arquivo .pepper.");
  const columns = db.prepare("PRAGMA table_info(relations)").all();
  if (!columns.some((c) => c.name === "accept"))
    db.exec(`BEGIN IMMEDIATE;
ALTER TABLE relations ADD COLUMN request TEXT;
ALTER TABLE relations ADD COLUMN accept TEXT;
UPDATE relations SET status='unsigned' WHERE status='accepted';
DELETE FROM relations WHERE status='pending';
COMMIT;`);
  atomic(() => {
    for (const row of db
      .prepare("SELECT name FROM users WHERE name NOT IN (SELECT route FROM profiles)")
      .all()) {
      const name = String(row.name);
      add(name, name, "");
      retire(name);
    }

    return true;
  });
  function atomic<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec(result ? "COMMIT" : "ROLLBACK");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const route = (access: string) =>
    db.prepare("SELECT route FROM profiles WHERE access=?").get(access)?.route as
      | string
      | undefined;
  const pair = (a: string, b: string) => [a, b].sort();
  function relation(a: string, b: string) {
    return db
      .prepare("SELECT * FROM relations WHERE a=? AND b=? AND (expires IS NULL OR expires>?)")
      .get(...pair(a, b), Date.now());
  }
  const accepted = (a: string, b: string) => relation(a, b)?.status === "accepted";
  const readable = (a: string, b: string) => {
    const row = relation(a, b);
    return (
      a === b ||
      row?.status === "accepted" ||
      row?.status === "changed" ||
      row?.status === "unsigned" ||
      (row?.status === "pending" && row.initiator === b)
    );
  };
  function list(name: string) {
    const profile = db
      .prepare("SELECT alias,username,visible FROM profiles WHERE route=?")
      .get(name);
    const peers = db
      .prepare(`SELECT p.route peer,p.alias,r.id,r.initiator,r.request,r.accept,CASE WHEN status='pending' THEN CASE WHEN initiator=? THEN 'outgoing' ELSE 'incoming' END ELSE status END status
 FROM relations r JOIN profiles p ON p.route=CASE WHEN a=? THEN b ELSE a END
 WHERE (a=? OR b=?) AND status IN ('pending','accepted','changed','unsigned') AND (expires IS NULL OR expires>?)`)
      .all(name, name, name, name, Date.now());
    return {
      ...profile,
      visible: !!profile?.visible,
      activeInvite: !!db
        .prepare(
          "SELECT 1 FROM invites JOIN profiles ON profiles.id=invites.owner WHERE profiles.route=? AND expires>?",
        )
        .get(name, Date.now()),
      // Pedidos enviados ficam no cofre de quem pediu. O servidor não confirma se o usuário existe.
      peers: peers
        .filter((p) => p.status !== "outgoing")
        .map(({ initiator, request, accept, ...p }) => ({
          ...p,
          peer: String(p.peer),
          outgoing: initiator === name,
          request: parsed(request),
          accept: parsed(accept),
        })),
    };
  }
  function configure(name: string, value: z.infer<typeof preferences>) {
    return atomic(() => {
      const before = db.prepare("SELECT username FROM profiles WHERE route=?").get(name)?.username;
      if (before !== value.username) {
        if (
          value.username &&
          (retired(value.username) ||
            db
              .prepare("SELECT 1 FROM profiles WHERE username=? OR access=? OR route=?")
              .get(value.username, value.username, value.username))
        )
          return false;
        if (before) retire(String(before));
      }
      db.prepare("UPDATE profiles SET username=?,visible=?,alias=? WHERE route=?").run(
        value.username,
        Number(value.visible),
        value.alias,
        name,
      );
      return true;
    });
  }
  function revoke(name: string) {
    db.prepare("DELETE FROM invites WHERE owner=(SELECT id FROM profiles WHERE route=?)").run(name);
  }
  function issue(name: string) {
    const invite = randomBytes(32).toString("base64url");
    const expires = Date.now() + day;
    db.prepare(
      "INSERT OR REPLACE INTO invites VALUES(?,(SELECT id FROM profiles WHERE route=?),?)",
    ).run(hash(invite), name, expires);
    return { invite, expires };
  }
  function count(name: string, status: string) {
    return Number(
      db
        .prepare(
          "SELECT count(*) n FROM relations WHERE (a=? OR b=?) AND status=? AND (expires IS NULL OR expires>?)",
        )
        .get(name, name, status, Date.now())?.n,
    );
  }
  function introduce(name: string, input: z.infer<typeof introduction>) {
    return atomic(() => {
      const peer =
        "invite" in input
          ? db
              .prepare(
                "DELETE FROM invites WHERE digest=? AND expires>? RETURNING (SELECT route FROM profiles WHERE id=invites.owner) AS owner",
              )
              .get(hash(input.invite), Date.now())?.owner
          : db
              .prepare("SELECT route FROM profiles WHERE username=? AND visible=1")
              .get(input.username)?.route;
      if (
        typeof peer !== "string" ||
        peer === name ||
        !db.prepare("SELECT 1 FROM users WHERE name=? AND device!='null'").get(peer)
      )
        return;
      const existing = relation(name, peer);
      if (existing && existing.status !== "changed" && existing.status !== "unsigned") return;
      if (db.prepare("SELECT 1 FROM relations WHERE id=?").get(input.proof.id)) return;
      if (
        [name, peer].some(
          (p) => count(p, "pending") >= maxPending || count(p, "accepted") >= maxContacts,
        )
      )
        return;
      db.prepare(
        "INSERT OR REPLACE INTO relations(a,b,id,initiator,status,expires,request) VALUES(?,?,?,?,'pending',?,?)",
      ).run(
        ...pair(name, peer),
        input.proof.id,
        name,
        Date.now() + 7 * day,
        JSON.stringify(input.proof),
      );
      return peer;
    });
  }
  function pending(name: string, peer: string, id: string) {
    const row = relation(name, peer);
    if (row?.status === "pending" && row.id === id && row.initiator === peer)
      return parsed(row.request);
  }
  function decide(name: string, input: z.infer<typeof decision>, close: () => void) {
    const { peer, id, action } = input;
    return atomic(() => {
      const row = relation(name, peer);
      if (!row || row.id !== id || !readable(name, peer)) return false;
      if (action !== "block" && (row.status !== "pending" || row.initiator === name)) return false;
      if (action === "accept" && [name, peer].some((p) => count(p, "accepted") >= maxContacts))
        return false;
      const status = action === "accept" ? "accepted" : action === "block" ? "blocked" : "declined";
      db.prepare("UPDATE relations SET status=?,expires=?,accept=? WHERE id=?").run(
        status,
        action === "decline" ? Date.now() + day : null,
        action === "accept" ? JSON.stringify(input.proof) : null,
        id,
      );
      if (action === "block") {
        db.prepare("DELETE FROM queue WHERE (src=? AND dst=?) OR (src=? AND dst=?)").run(
          name,
          peer,
          peer,
          name,
        );
        close();
      }
      return true;
    });
  }
  function reset(name: string, access?: string) {
    revoke(name);
    db.prepare("UPDATE profiles SET visible=0 WHERE route=?").run(name);
    if (access) db.prepare("UPDATE profiles SET access=? WHERE route=?").run(access, name);
    db.prepare("DELETE FROM relations WHERE (a=? OR b=?) AND status='pending'").run(name, name);
    db.prepare(
      "UPDATE relations SET status='changed',accept=NULL WHERE (a=? OR b=?) AND status IN ('accepted','unsigned')",
    ).run(name, name);
  }
  // Chamado dentro da transação que remove a conta.
  function forget(name: string) {
    const profile = db.prepare("SELECT access,username FROM profiles WHERE route=?").get(name);
    revoke(name);
    for (const value of [name, profile?.access, profile?.username])
      if (value) retire(String(value));
    db.prepare("DELETE FROM relations WHERE a=? OR b=?").run(name, name);
    db.prepare("DELETE FROM profiles WHERE route=?").run(name);
  }
  const related = (a: string, b: string) =>
    !!db.prepare("SELECT 1 FROM relations WHERE a=? AND b=?").get(...pair(a, b));
  function expire() {
    db.prepare("DELETE FROM invites WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM relations WHERE expires<=?").run(Date.now());
  }
  return {
    add,
    atomic,
    route,
    accepted,
    readable,
    list,
    configure,
    revoke,
    issue,
    introduce,
    pending,
    decide,
    reset,
    forget,
    related,
    retired,
    expire,
  };
}
