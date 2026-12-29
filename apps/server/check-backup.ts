// Verificação offline. A referência deve ser uma base confiável da mesma instalação.
import { createHash, createHmac } from "node:crypto";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

function inspect(path: string, run: (db: DatabaseSync) => void) {
  if (!lstatSync(path).isFile()) throw Error("Arquivo de banco inválido.");
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("BEGIN");
    if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok")
      throw Error("Falha de integridade no banco.");
    run(db);
  } finally {
    db.close();
  }
}

export function checkBackup(path: string, reference?: string) {
  if (reference) {
    const source = lstatSync(reference, { bigint: true });
    const copy = lstatSync(path, { bigint: true });
    if (source.dev === copy.dev && source.ino === copy.ino)
      throw Error("A cópia não pode servir como referência de si mesma.");
    checkBackup(reference);
  }
  const key = `${path}.pepper`;
  if (!lstatSync(key).isFile() || lstatSync(key).size !== 32) throw Error("Chave inválida.");
  const reservation = createHmac("sha256", readFileSync(key))
    .update("reservation")
    .digest("base64");
  inspect(path, (db) => {
    if (
      db.prepare("SELECT value FROM settings WHERE name='reservation'").get()?.value !== reservation
    )
      throw Error("Chave de reservas divergente.");
    inspect(`${path}.witness.sqlite`, (witness) => {
      const head = witness.prepare("SELECT sid,digest FROM head WHERE a=? AND b=?");
      let count = 0;
      for (const { a, b, record, sid } of db
        .prepare("SELECT a,b,record,json_extract(record,'$.sid') sid FROM channel")
        .iterate()) {
        const ref = head.get(a, b);
        if (
          !ref ||
          typeof record !== "string" ||
          ref.digest !== createHash("sha256").update(record).digest("hex") ||
          typeof sid !== "string" ||
          ref.sid !== sid
        )
          throw Error("Canal divergente da testemunha.");
        count++;
      }
      if (count !== witness.prepare("SELECT count(*) n FROM head").get()?.n)
        throw Error("Testemunha sem canal correspondente.");
    });
    if (reference)
      inspect(reference, (current) => {
        // Comparação conservadora. Interrompe também em caso de inclusão posterior.
        for (const query of [
          "SELECT * FROM settings ORDER BY name",
          "SELECT * FROM users ORDER BY name",
          "SELECT * FROM profiles ORDER BY id",
          "SELECT * FROM retired ORDER BY digest",
          "SELECT * FROM erased ORDER BY name",
          "SELECT * FROM witnessed ORDER BY version",
          "SELECT * FROM identity_log ORDER BY name,version",
          "SELECT * FROM relations ORDER BY a,b",
          "SELECT * FROM channel ORDER BY a,b",
          "SELECT * FROM continuity ORDER BY name,version",
          "SELECT * FROM invites ORDER BY digest",
          "SELECT * FROM queue ORDER BY rowid",
          "SELECT * FROM reports ORDER BY id",
          "SELECT * FROM mailbox ORDER BY box",
          "SELECT * FROM parcel ORDER BY box,seq",
        ]) {
          const rows = current.prepare(query).iterate();
          for (const row of db.prepare(query).iterate())
            if (JSON.stringify(row) !== JSON.stringify(rows.next().value))
              throw Error("Estado divergente. Reconcilie antes de restaurar.");
          if (!rows.next().done) throw Error("Estado incompleto. Reconcilie antes de restaurar.");
        }
      });
  });
}

if (import.meta.main) {
  const [, , folder, reference] = process.argv;
  if (!folder || !reference || process.argv.length !== 4)
    throw Error("Informe a pasta da cópia e o banco de referência.");
  try {
    checkBackup(join(folder, "entrelace.sqlite"), reference);
    console.log("Cópia coerente nos itens comparados. Reabertura exige revisão operacional.");
  } catch {
    console.error("Verificação recusada. Confira o conjunto, a referência e a reconciliação.");
    process.exitCode = 1;
  }
}
