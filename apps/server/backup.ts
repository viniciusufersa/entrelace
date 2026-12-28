// Cópia consistente do servidor em uso, com a chave de reservas e a testemunha.
// Uso: node apps/server/backup.ts <pasta nova>. DB_PATH escolhe o banco.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
const path = process.env.DB_PATH ?? "entrelace.sqlite";
const target = process.argv[2];
if (!target) throw Error("Informe uma pasta nova para a cópia.");
if (!existsSync(path)) throw Error("Banco não encontrado.");
mkdirSync(target);
const copy = join(target, "entrelace.sqlite");
// As duas bases são copiadas em sequência. Pare o servidor para uma cópia no mesmo instante.
for (const suffix of ["", ".witness.sqlite"]) {
  const db = new DatabaseSync(path + suffix, { readOnly: true });
  db.prepare("VACUUM INTO ?").run(copy + suffix);
  db.close();
  const check = new DatabaseSync(copy + suffix, { readOnly: true });
  const result = check.prepare("PRAGMA integrity_check").get()?.integrity_check;
  check.close();
  if (result !== "ok") throw Error("A cópia não passou na verificação de integridade.");
}
if (existsSync(`${path}.pepper`)) copyFileSync(`${path}.pepper`, `${copy}.pepper`);
console.log(
  `Cópia verificada em ${target}. Contém metadados e a chave de reservas. Guarde cifrada.`,
);
