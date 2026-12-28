import { z } from "zod";
import { handle, envelope } from "./schema.ts";
const position = z.int().nonnegative();
const ticket = z.strictObject({
  sid: z.uuidv4(),
  id: z.uuidv4(),
  seq: position,
  kind: z.enum(["offer", "welcome", "message", "commit"]),
});
export const frame = ticket.extend({
  v: z.literal(2),
  suite: z.literal(0xf00d),
  data: z.base64().min(4).max(20000),
  binding: envelope.optional(),
});
export type Frame = z.infer<typeof frame>;
const target = { peer: handle };
export const action = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("list") }),
  z.strictObject({ ...target, op: z.literal("reserve"), ticket }),
  z.strictObject({ ...target, op: z.literal("publish"), frame }),
  z.strictObject({
    ...target,
    op: z.literal("ack"),
    sid: z.uuidv4(),
    seq: position,
    id: z.uuidv4(),
  }),
  z.strictObject({ ...target, op: z.literal("close"), sid: z.uuidv4() }),
]);
export type Action = z.infer<typeof action>;
export const channels = z.array(
  z.strictObject({
    ...target,
    sid: z.uuidv4(),
    seq: position,
    closed: z.boolean(),
    diverged: z.boolean().optional(),
    owner: handle,
    lock: z.strictObject({ writer: handle, ticket }).optional(),
    last: z.uuidv4().optional(),
    received: position,
    incoming: z.array(frame).max(64),
  }),
);
export type View = z.infer<typeof channels>[number];
export type Conversation = {
  version: 1;
  sid: string;
  peer: string;
  pin: string;
  seq: number;
  epoch: number;
  phase: "waiting" | "active" | "blocked" | "closed" | "legacy" | "invited";
  localKey?: string;
  remoteKey?: string;
  state?: string;
  offer?: string;
  outbox?: Frame;
  ack?: { seq: number; id: string };
};
export type Observation = {
  app: string;
  sid: string;
  epoch: number;
  seq: number;
  generation: number;
  binary: number;
  json: number;
  pin: string;
};
