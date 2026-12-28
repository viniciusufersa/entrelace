import { z } from "zod";
// A CSP proíbe avaliação de texto. Sem isto o Zod tenta compilar validadores e gera violações.
z.config({ jitless: true });
export const handle = z.string().regex(/^[a-z][a-z0-9_]{2,23}$/);
export const binary = (bytes: number) =>
  z.base64().pipe(z.string().refine((x) => atob(x).length === bytes && btoa(atob(x)) === x));
export const identity = z.strictObject({ name: handle, kem: binary(1216), verify: binary(32) });
export type Identity = z.infer<typeof identity>;
export const envelope = z.strictObject({
  v: z.literal(1),
  id: z.uuidv4(),
  from: handle,
  to: handle,
  sender: binary(32),
  recipient: binary(32),
  enc: binary(1120),
  body: z
    .base64()
    .min(24)
    .max(5484)
    .pipe(
      z.string().refine((x) => {
        const raw = atob(x);
        return raw.length >= 17 && raw.length <= 4112 && btoa(raw) === x;
      }),
    ),
  sig: binary(64),
});
export type Envelope = z.infer<typeof envelope>;
const password = z.string().min(12).max(128);
export const pseudonym = z
  .string()
  .trim()
  .max(32)
  .regex(/^[\p{L}\p{M}\p{N} ._-]*$/u);
const access = z.string().regex(/^a[0-9a-f]{23}$/);
export const publicName = handle.refine((v) => !/^[ap][0-9a-f]{23}$/.test(v));
export const preferences = z
  .strictObject({ alias: pseudonym, username: publicName.nullable(), visible: z.boolean() })
  .refine((v) => !v.visible || !!v.username);
export const invitation = z.string().regex(/^[\w-]{43}$/);
export const reportInput = z.strictObject({
  peer: handle,
  category: z.enum(["spam", "assedio", "golpe", "outro"]),
  note: z.string().max(1000),
  excerpts: z.array(z.string().max(1000)).max(5),
});
export const commands = {
  register: z.strictObject({
    device: identity.refine((d) => /^p[0-9a-f]{23}$/.test(d.name)),
    password,
    recovery: binary(32),
    access,
    alias: pseudonym,
    work: z.strictObject({ challenge: z.string().max(120), nonce: z.int().nonnegative() }),
  }),
  challenge: z.strictObject({}),
  password: z.strictObject({ password, next: password }).refine((v) => v.password !== v.next),
  erase: z.strictObject({ password }),
  export: z.strictObject({}),
  target: z.strictObject({ name: handle, code: binary(32) }),
  login: z.strictObject({ name: handle, password }),
  send: envelope,
  ack: z.strictObject({ id: z.uuidv4() }),
  revoke: z.strictObject({ password }),
  inbox: z.strictObject({}),
  logout: z.strictObject({}),
};
export const mailbox = z.strictObject({
  messages: z.array(envelope),
  receipts: z.array(z.uuidv4()),
});
