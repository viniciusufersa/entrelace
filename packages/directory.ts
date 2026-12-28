import { z } from "zod";
import { handle, invitation, pseudonym, publicName } from "./schema.ts";
import { acceptProof, continuity, requestProof } from "./consent.ts";
import { binary, identity } from "./schema.ts";
export const introduction = z.union([
  z.strictObject({ username: publicName, proof: requestProof }),
  z.strictObject({ invite: invitation, proof: requestProof }),
]);
const reference = { peer: handle, id: z.uuidv4() };
export const decision = z.discriminatedUnion("action", [
  z.strictObject({ ...reference, action: z.literal("accept"), proof: acceptProof }),
  z.strictObject({ ...reference, action: z.enum(["decline", "block"]) }),
]);
export const directory = z.strictObject({
  alias: pseudonym,
  username: handle.nullable(),
  visible: z.boolean(),
  activeInvite: z.boolean(),
  peers: z.array(
    z.strictObject({
      ...reference,
      alias: pseudonym,
      outgoing: z.boolean(),
      status: z.enum(["incoming", "accepted", "changed", "unsigned"]),
      request: requestProof.nullable(),
      accept: acceptProof.nullable(),
    }),
  ),
});
export type Person = z.infer<typeof directory>["peers"][number];
const recovery = binary(32);
const password = z.string().min(12).max(128);
export const recover = z
  .strictObject({
    device: identity,
    name: handle,
    access: z.string().regex(/^a[0-9a-f]{23}$/),
    password,
    code: recovery,
    recovery,
    continuity: continuity.optional(),
  })
  .refine(
    (data) =>
      data.code !== data.recovery && data.access !== data.name && data.access !== data.device.name,
  );
