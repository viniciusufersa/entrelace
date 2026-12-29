// Cópia local com verificação dos canais e da chave de reservas.
import { checkBackup } from "./check-backup.ts";
// Uso: node apps/server/backup.ts <pasta nova>. DB_PATH escolhe o banco.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
const path = process.env.DB_PATH ?? "entrelace.sqlite";
const target = process.argv[2];
if (!target) throw Error("Informe uma pasta nova para a cópia.");
if (!existsSync(path)) throw Error("Banco não encontrado.");
if (!existsSync(`${path}.pepper`) || !existsSync(`${path}.witness.sqlite`))
  throw Error("Conjunto de origem incompleto.");
mkdirSync(target, { mode: 0o700 });
const copy = join(target, "entrelace.sqlite");
// As duas bases são copiadas em sequência. Pare o servidor para uma cópia no mesmo instante.
for (const suffix of ["", ".witness.sqlite"]) {
  const db = new DatabaseSync(path + suffix, { readOnly: true });
  try {
    db.prepare("VACUUM INTO ?").run(copy + suffix);
  } finally {
    db.close();
  }
}
copyFileSync(`${path}.pepper`, `${copy}.pepper`);
// Detecta alterações observáveis desde a cópia. Escritas devem permanecer suspensas.
checkBackup(copy, path);
console.log(
  `Cópia verificada em ${target}. Contém metadados e a chave de reservas. Guarde cifrada.`,
);
