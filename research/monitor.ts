import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { handle } from "../packages/schema.ts";
import { prove, verifyRecord, type IdentityEvent } from "../packages/transparency.ts";

const identity = z.strictObject({
  name: handle,
  size: z.int().positive(),
  root: z.base64().length(44),
});
const session = z.strictObject({
  sid: z.uuidv4(),
  seq: z.int().nonnegative(),
  closed: z.boolean(),
});
const snapshot = z.strictObject({
  format: z.literal("entrelace-monitor/1"),
  accounts: z.tuple([identity, identity]),
  session,
});
const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");

async function observe() {
  const [mode, path, first, second, out, prior, pin] = process.argv.slice(2);
  if (
    !(
      (mode === "init" && process.argv.length === 7) ||
      (mode === "check" && process.argv.length === 9)
    )
  )
    throw Error("Argumentos inválidos.");
  const names = [handle.parse(first), handle.parse(second)].sort();
  if (names[0] === names[1]) throw Error("Participantes inválidos.");
  let previous: z.infer<typeof snapshot> | undefined;
  if (mode === "check") {
    const data = readFileSync(prior);
    if (digest(data) !== pin) throw Error("Referência inválida.");
    previous = snapshot.parse(JSON.parse(data.toString("utf8")));
  }
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("BEGIN");
    const accounts = [];
    for (const [i, name] of names.entries()) {
      const events = db
        .prepare("SELECT version,kind,pin FROM identity_log WHERE name=? ORDER BY version")
        .all(name) as IdentityEvent[];
      const anchor = previous?.accounts[i];
      if (
        !events.length ||
        events.length < (anchor?.size ?? 0) ||
        events.some((event, i) => event.version !== i + 1)
      )
        throw Error("Sequência inválida.");
      const device = JSON.parse(
        String(db.prepare("SELECT device FROM users WHERE name=?").get(name)?.device),
      );
      const proof = await prove(events, anchor?.size ?? 0);
      accounts.push((await verifyRecord(name, { ...proof, device }, anchor)).checkpoint);
    }
    const row = db
      .prepare(
        "SELECT json_extract(record,'$.sid') sid,json_extract(record,'$.seq') seq,json_type(record,'$.closed') status FROM channel WHERE a=? AND b=?",
      )
      .get(...names);
    if (!row || (row.status !== "true" && row.status !== "false")) throw Error("Canal inválido.");
    const current = session.parse({ sid: row.sid, seq: row.seq, closed: row.status === "true" });
    const old = previous?.session;
    if (
      previous &&
      !current.closed &&
      accounts.some((point, i) => point.root !== previous.accounts[i].root)
    )
      throw Error("Identidade alterada sem encerramento.");
    if (
      old &&
      (old.sid !== current.sid ||
        current.seq < old.seq ||
        (old.closed && (!current.closed || current.seq !== old.seq)))
    )
      throw Error("Continuidade não estabelecida.");
    const data = Buffer.from(
      JSON.stringify(snapshot.parse({ format: "entrelace-monitor/1", accounts, session: current })),
    );
    db.exec("COMMIT");
    writeFileSync(out, data, { flag: "wx", mode: 0o600 });
    console.log(digest(data));
  } finally {
    db.close();
  }
}
try {
  await observe();
} catch {
  console.error(
    "Observação recusada. Confira argumentos, destino novo, referência e continuidade do par.",
  );
  process.exitCode = 1;
}
