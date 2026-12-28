import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { handle } from "../packages/schema.ts";

const identity = z.strictObject({
  name: handle,
  size: z
    .int()
    .positive()
    .max(2 ** 30),
  root: z
    .base64()
    .length(44)
    .refine((value) => {
      const raw = Buffer.from(value, "base64");
      return raw.length === 32 && raw.toString("base64") === value;
    }),
});
const session = z.strictObject({
  sid: z.uuidv4(),
  seq: z.int().nonnegative(),
  closed: z.boolean(),
});
export const snapshot = z
  .strictObject({
    format: z.literal("entrelace-monitor/1"),
    accounts: z.tuple([identity, identity]),
    session,
  })
  .refine(({ accounts }) => accounts[0].name < accounts[1].name);

export const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");

// A impressão deve chegar por um canal confiável fora do domínio observado.
export function readPinned(path: string, pin: string) {
  const data = readFileSync(path);
  if (!/^[a-f0-9]{64}$/.test(pin) || digest(data) !== pin) throw Error("Referência inválida.");
  return snapshot.parse(JSON.parse(data.toString("utf8")));
}

export function compare(left: z.infer<typeof snapshot>, right: z.infer<typeof snapshot>) {
  if (left.accounts.some((account, i) => account.name !== right.accounts[i].name))
    throw Error("Participantes diferentes.");
  return left.accounts.map((account, i) => {
    const other = right.accounts[i];
    if (account.size !== other.size) return "inconclusivo" as const;
    return account.root === other.root ? ("concordante" as const) : ("conflito" as const);
  });
}
