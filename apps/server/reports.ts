import { DatabaseSync } from "node:sqlite";
// Leitura local pelo operador. Trechos são declarações de quem denuncia, sem prova de autoria.
const db = new DatabaseSync(process.env.DB_PATH ?? "entrelace.sqlite", { readOnly: true });
for (const row of db
  .prepare("SELECT id,subject,category,body,created FROM reports ORDER BY created")
  .all())
  console.log(JSON.stringify({ ...row, body: JSON.parse(String(row.body)) }));
db.close();
