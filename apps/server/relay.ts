import type { DatabaseSync } from "node:sqlite";
import { timingSafeEqual } from "node:crypto";
import type { Operation } from "../../packages/relay.ts";
import { hash } from "./auth.ts";
// Caixas sem dono registrado. Guarda digests das capacidades e o dia, nunca conta, IP ou hora.
const capacity = 100;
const parcelDays = 7;
const boxDays = 30;
const maxBoxes = 100000;
const today = () => Math.floor(Date.now() / 86400000);
const same = (a: unknown, b: string) =>
  typeof a === "string" && timingSafeEqual(Buffer.from(a), Buffer.from(hash(b)));
export function relay(db: DatabaseSync) {
  // WITHOUT ROWID evita um contador global que revelaria a ordem de chegada entre caixas.
  db.exec(`CREATE TABLE IF NOT EXISTS mailbox(box TEXT PRIMARY KEY,read TEXT NOT NULL,write TEXT NOT NULL,bundle TEXT,next INTEGER NOT NULL,day INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS parcel(box TEXT NOT NULL,seq INTEGER NOT NULL,data TEXT NOT NULL,day INTEGER NOT NULL,PRIMARY KEY(box,seq)) WITHOUT ROWID;`);
  const find = (box: string) =>
    db.prepare("SELECT read,write,bundle,next FROM mailbox WHERE box=?").get(hash(box));
  function drop(box: string) {
    db.prepare("DELETE FROM parcel WHERE box=?").run(box);
    db.prepare("DELETE FROM mailbox WHERE box=?").run(box);
  }
  // undefined representa caixa ausente ou capacidade incorreta, sem distinção.
  function handle(input: Operation): object | undefined {
    const row = find(input.box);
    const box = hash(input.box);
    if (input.op === "create") {
      if (row) return same(row.read, input.read) && same(row.write, input.write) ? {} : undefined;
      if (Number(db.prepare("SELECT count(*) n FROM mailbox").get()?.n) >= maxBoxes) return;
      db.prepare("INSERT INTO mailbox VALUES(?,?,?,?,1,?)").run(
        box,
        hash(input.read),
        hash(input.write),
        input.bundle ? JSON.stringify(input.bundle) : null,
        today(),
      );
      return {};
    }
    if (!row) return;
    if (input.op === "bundle")
      return same(row.write, input.write) && row.bundle
        ? { bundle: JSON.parse(String(row.bundle)) }
        : undefined;
    if (input.op === "put") {
      if (!same(row.write, input.write)) return;
      const n = Number(db.prepare("SELECT count(*) n FROM parcel WHERE box=?").get(box)?.n);
      if (n >= capacity) return { full: true };
      const seq = Number(row.next);
      db.prepare("INSERT INTO parcel VALUES(?,?,?,?)").run(
        box,
        seq,
        JSON.stringify(input.data),
        today(),
      );
      db.prepare("UPDATE mailbox SET next=? WHERE box=?").run(seq + 1, box);
      return {};
    }
    if (!same(row.read, input.read)) return;
    if (input.op === "drop") {
      drop(box);
      return {};
    }
    db.prepare("DELETE FROM parcel WHERE box=? AND seq<=?").run(box, input.seen);
    db.prepare("UPDATE mailbox SET day=? WHERE box=? AND day<>?").run(today(), box, today());
    return {
      items: db
        .prepare("SELECT seq,data FROM parcel WHERE box=? ORDER BY seq LIMIT 20")
        .all(box)
        .map((r) => ({ seq: r.seq, data: JSON.parse(String(r.data)) })),
    };
  }
  function expire() {
    db.prepare("DELETE FROM parcel WHERE day<?").run(today() - parcelDays);
    for (const r of db.prepare("SELECT box FROM mailbox WHERE day<?").all(today() - boxDays))
      drop(String(r.box));
  }
  return { handle, expire };
}
