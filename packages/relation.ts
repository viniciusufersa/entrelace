import type { Content, Grant, Inbox, Party, PartyKeys, Sealed } from "./relay.ts";
export type Candidate = { id: string; party: Party; reply: Grant; alias: string };
export type Parcel = { id: string; target: Grant; data: Sealed };
// Tudo fica no cofre. O servidor não recebe este registro nem sabe que ele existe.
export type Relation = {
  id: string;
  phase: "offered" | "requested" | "active" | "closed";
  reason?: "local" | "remote" | "unreachable" | "blocked" | "expired";
  created: number;
  alias: string;
  peerAlias: string;
  keys?: PartyKeys;
  inbox?: Inbox;
  cursor: number;
  // Chaves e caixa anteriores a uma renovação, mantidas para mensagens em trânsito.
  previous?: { keys: PartyKeys; inbox: Inbox; cursor: number; until: number; retire?: boolean };
  drops: Inbox[];
  invite?: string;
  candidates: Candidate[];
  requestId?: string;
  peer?: Party;
  pins: string[];
  ownPins: string[];
  grant?: Grant;
  outbox: Parcel[];
  seen: string[];
  sent: number;
  received: number;
};
export type RelayObservation = {
  app: string;
  bytes: number;
  body: number;
  pin: string;
  position?: number;
  gap?: boolean;
};
export type { Content };
