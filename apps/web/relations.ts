import { z } from "zod";
import { bytes, decode, encode } from "../../packages/crypto.ts";
import {
  generateParty,
  inbox,
  invitation,
  openFrom,
  parcels,
  party,
  pinOf,
  readInvitation,
  sealTo,
  type Content,
  type Grant,
  type Operation,
  type Party,
  type PartyKeys,
} from "../../packages/relay.ts";
import type { Candidate, Relation } from "../../packages/relation.ts";
import { keyFor, type vault } from "../../packages/vault.ts";
import { version } from "../../packages/version.ts";

type Box = Awaited<ReturnType<typeof vault>>;
type Work = { challenge: string; nonce: number };
export class Missing extends Error {}
type Unproven = Operation extends infer O
  ? O extends { work: Work }
    ? Omit<O, "work">
    : O
  : never;
// Deve lançar Missing em 404 e nunca enviar credenciais de sessão.
export type Relay = (input: Unproven) => Promise<unknown>;
const day = 86400000;
const uuid = () => crypto.randomUUID();
export const independent = (name: string) => name.startsWith("r:");
const backupFormat = "entrelace-relations/1";
export function relations(
  box: Box,
  call: Relay,
  visible: (name: string) => boolean,
  changed: () => void,
) {
  const { state } = box;
  const all = () => state.relations ?? [];
  const get = (id: string) => all().find((r) => r.id === id);
  function edit(id: string) {
    const r = get(id);
    if (!r) throw Error("Relação ausente.");
    return structuredClone(r);
  }
  async function keep(r: Relation) {
    state.relations = all()
      .filter((x) => x.id !== r.id)
      .concat(structuredClone(r));
    await box.save();
    changed();
  }
  async function forget(id: string) {
    state.relations = all().filter((x) => x.id !== id);
    await box.save();
    changed();
  }
  async function prepare(r: Relation, own: PartyKeys | null) {
    if (!r.inbox || r.inbox.made) return;
    const { box: address, read, write } = r.inbox;
    await call({ op: "create", box: address, read, write, bundle: own?.party ?? null });
    r.inbox.made = true;
    await keep(r);
  }
  async function dispose(r: Relation) {
    for (const old of [...r.drops]) {
      try {
        await call({ op: "drop", box: old.box, read: old.read });
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
      }
      r.drops = r.drops.filter((x) => x.box !== old.box);
      await keep(r);
    }
  }
  // Encerramento apaga as chaves privadas locais. O histórico permanece até a pessoa removê-lo.
  function finish(r: Relation, reason: Relation["reason"]) {
    r.phase = "closed";
    r.reason = reason;
    if (r.inbox?.made) r.drops.push(r.inbox);
    if (r.previous) r.drops.push(r.previous.inbox);
    for (const field of ["inbox", "previous", "grant", "keys", "invite"] as const) delete r[field];
    r.candidates = [];
  }
  async function flush(id: string) {
    const r = edit(id);
    for (const p of [...r.outbox]) {
      try {
        await call({ op: "put", ...p.target, data: p.data });
      } catch (error) {
        if (!(error instanceof Missing)) throw error;
        r.outbox = [];
        if (r.phase !== "closed") finish(r, "unreachable");
        await keep(r);
        break;
      }
      r.outbox = r.outbox.filter((x) => x.id !== p.id);
      const sent = state.messages.find((m) => m.id === p.id && m.peer === r.id);
      if (sent) sent.status = "Enviada";
      await keep(r);
    }
    await dispose(r);
  }
  async function post(r: Relation, keys: PartyKeys, peer: Party, target: Grant, value: Content) {
    const data = await sealTo(keys, peer, target.box, value);
    r.outbox.push({ id: value.id, target, data });
    return data;
  }
  function blank(phase: Relation["phase"], alias: string): Relation {
    return {
      id: `r:${uuid()}`,
      phase,
      alias,
      created: Date.now(),
      peerAlias: "",
      cursor: 0,
      drops: [],
      candidates: [],
      pins: [],
      ownPins: [],
      outbox: [],
      seen: [],
      sent: 0,
      received: 0,
    };
  }
  async function offer(alias: string) {
    const r = blank("offered", alias);
    r.keys = await generateParty();
    r.inbox = inbox();
    const pin = await pinOf(r.keys.party);
    r.ownPins = [pin];
    r.invite = invitation({ box: r.inbox.box, write: r.inbox.write }, pin);
    await keep(r);
    await prepare(r, r.keys);
    return r.invite;
  }
  async function join(code: string, alias: string) {
    const { target, pin } = readInvitation(code);
    if (all().some((r) => r.ownPins.includes(pin) || r.pins.includes(pin)))
      throw Error("Este convite já foi usado ou criado neste cofre.");
    let peer: Party;
    try {
      const { bundle } = z
        .strictObject({ bundle: party })
        .parse(await call({ op: "bundle", ...target }));
      peer = bundle;
    } catch (error) {
      if (error instanceof Missing) throw Error("Convite indisponível, usado ou vencido.");
      throw error;
    }
    // O convite carrega a impressão. Um servidor que troque as chaves é detectado aqui.
    if ((await pinOf(peer)) !== pin)
      throw Error("As chaves recebidas não correspondem ao convite. Operação bloqueada.");
    const r = blank("requested", alias);
    r.keys = await generateParty();
    r.inbox = inbox();
    r.ownPins = [await pinOf(r.keys.party)];
    r.peer = peer;
    r.pins = [pin];
    r.requestId = uuid();
    const reply = { box: r.inbox.box, write: r.inbox.write };
    await post(r, r.keys, peer, target, {
      id: r.requestId,
      type: "request",
      party: r.keys.party,
      reply,
      alias,
    });
    await keep(r);
    await prepare(r, null);
    await flush(r.id);
  }
  async function agree(id: string, candidate: Candidate) {
    const r = edit(id);
    if (r.phase !== "offered" || !r.keys || !r.inbox) throw Error("Convite encerrado.");
    r.drops.push(r.inbox);
    r.inbox = inbox();
    r.cursor = 0;
    r.peer = candidate.party;
    r.pins = [await pinOf(candidate.party)];
    r.grant = candidate.reply;
    r.peerAlias = candidate.alias;
    r.phase = "active";
    r.candidates = [];
    delete r.invite;
    await post(r, r.keys, candidate.party, candidate.reply, {
      id: uuid(),
      type: "accept",
      request: candidate.id,
      reply: { box: r.inbox.box, write: r.inbox.write },
      alias: r.alias,
    });
    await keep(r);
    await prepare(r, null);
    await flush(id);
  }
  async function decline(id: string, candidate: string) {
    const r = edit(id);
    r.candidates = r.candidates.filter((c) => c.id !== candidate);
    await keep(r);
  }
  async function send(id: string, text: string) {
    const r = edit(id);
    if (r.phase !== "active" || !r.keys || !r.peer || !r.grant)
      throw Error("Relação indisponível para envio.");
    if (!text.trim() || bytes(text).length > 4096)
      throw Error("Use entre 1 e 4096 bytes de texto.");
    const message = uuid();
    const n = r.sent + 1;
    const data = await post(r, r.keys, r.peer, r.grant, { id: message, type: "text", text, n });
    r.sent = n;
    state.messages.push({
      id: message,
      peer: id,
      text,
      time: Date.now(),
      status: "Pendente",
      relay: observe(data, r.pins.at(-1) ?? "", n),
    });
    await keep(r);
    await flush(id);
  }
  const observe = (data: { body: string }, pin: string, position?: number) => ({
    app: version,
    pin,
    position,
    body: decode(data.body).length,
    bytes: bytes(JSON.stringify(data)).length,
  });
  async function rotate(id: string) {
    const r = edit(id);
    if (r.phase !== "active" || !r.keys || !r.inbox || !r.peer || !r.grant)
      throw Error("Relação indisponível.");
    if (r.previous) throw Error("A renovação anterior ainda está em andamento.");
    const old = r.keys;
    const next = await generateParty();
    r.previous = { keys: old, inbox: r.inbox, cursor: r.cursor, until: Date.now() + 7 * day };
    r.keys = next;
    r.inbox = inbox();
    r.cursor = 0;
    r.ownPins.push(await pinOf(next.party));
    // Assinada pelas chaves anteriores. É a prova de continuidade para o contato.
    await post(r, old, r.peer, r.grant, {
      id: uuid(),
      type: "rotate",
      party: next.party,
      reply: { box: r.inbox.box, write: r.inbox.write },
    });
    await keep(r);
    await prepare(r, null);
    await flush(id);
  }
  async function end(id: string, notify: boolean) {
    const r = edit(id);
    if (r.phase === "active" && notify && r.keys && r.peer && r.grant)
      await post(r, r.keys, r.peer, r.grant, { id: uuid(), type: "close" });
    else r.outbox = [];
    finish(r, notify ? "local" : "blocked");
    await keep(r);
    await flush(id);
  }
  async function cancel(id: string) {
    await end(id, true);
    await forget(id);
  }
  async function apply(r: Relation, value: Content, data: { body: string }) {
    if (r.seen.includes(value.id)) return;
    r.seen.push(value.id);
    if (r.phase === "offered") {
      if (value.type === "request" && r.candidates.length < 5)
        r.candidates.push({
          id: value.id,
          party: value.party,
          reply: value.reply,
          alias: value.alias,
        });
      return;
    }
    if (r.phase === "requested") {
      if (value.type !== "accept" || value.request !== r.requestId) return;
      r.grant = value.reply;
      r.peerAlias = value.alias;
      r.phase = "active";
      return;
    }
    if (value.type === "rotate") {
      r.peer = value.party;
      r.grant = value.reply;
      r.pins.push(await pinOf(value.party));
    } else if (value.type === "close") {
      r.outbox = [];
      finish(r, "remote");
    } else if (value.type === "text" && value.text.trim() && bytes(value.text).length <= 4096) {
      const gap = value.n !== undefined && value.n !== r.received + 1;
      r.received = Math.max(r.received, value.n ?? 0);
      state.messages.push({
        id: value.id,
        peer: r.id,
        text: value.text,
        time: Date.now(),
        status: "Recebida",
        unread: !visible(r.id),
        relay: { ...observe(data, r.pins.at(-1) ?? "", value.n), gap },
      });
    }
  }
  async function drain(id: string, old: boolean) {
    for (;;) {
      const r = edit(id);
      const source = old ? r.previous : r;
      const { keys, inbox: from } = source ?? {};
      if (!source || !keys || !from || r.phase === "closed") return;
      const { items } = parcels.parse(
        await call({ op: "take", box: from.box, read: from.read, seen: source.cursor }),
      );
      if (!items.length) return;
      for (const item of items) {
        if (item.seq <= source.cursor) continue;
        source.cursor = item.seq;
        let value: Content | undefined;
        try {
          value = await openFrom(keys, from.box, item.data, r.peer);
        } catch {
          // Pacote inválido é descartado. Quem possui o convite pode enviar lixo para a caixa.
        }
        if (value) await apply(r, value, item.data);
        if (value && !old && r.previous) r.previous.retire = true;
        await keep(r);
        if (get(id)?.phase === "closed") return;
      }
    }
  }
  async function poll(id: string) {
    const start = get(id);
    if (!start) return;
    if (start.phase === "closed") return flush(id);
    if (["offered", "requested"].includes(start.phase)) {
      const limit = start.phase === "offered" ? day : 7 * day;
      if (start.created + limit < Date.now() && !start.candidates.length) return cancel(id);
    }
    await prepare(edit(id), start.phase === "offered" ? (start.keys ?? null) : null);
    const retiring = start.previous?.retire || (start.previous?.until ?? Infinity) < Date.now();
    try {
      if (start.previous) await drain(id, true);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
    }
    if (retiring) {
      const r = edit(id);
      if (r.previous) {
        r.drops.push(r.previous.inbox);
        delete r.previous;
        await keep(r);
      }
    }
    try {
      await drain(id, false);
    } catch (error) {
      if (!(error instanceof Missing)) throw error;
      const r = edit(id);
      finish(r, "expired");
      await keep(r);
    }
    await flush(id);
  }
  async function sync(only?: string) {
    for (const { id, phase, outbox, drops } of [...all()]) {
      if (only && id !== only) continue;
      if (phase === "closed" && !outbox.length && !drops.length) continue;
      await poll(id);
    }
  }
  async function backup(phrase: string) {
    const salt = encode(crypto.getRandomValues(new Uint8Array(16)).buffer);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const active = all().filter((r) => r.phase === "active" && !r.outbox.length);
    if (!active.length) throw Error("Nenhuma relação ativa para copiar.");
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: bytes(backupFormat) },
      await keyFor(phrase, salt),
      bytes(JSON.stringify(active)),
    );
    return JSON.stringify({
      format: backupFormat,
      salt,
      iv: encode(iv.buffer),
      data: encode(data),
    });
  }
  async function restore(raw: string, phrase: string) {
    let items: Relation[];
    try {
      const file = z
        .strictObject({
          format: z.literal(backupFormat),
          salt: z.base64(),
          iv: z.base64(),
          data: z.base64(),
        })
        .parse(JSON.parse(raw));
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: decode(file.iv), additionalData: bytes(backupFormat) },
        await keyFor(phrase, file.salt),
        decode(file.data),
      );
      items = JSON.parse(new TextDecoder().decode(plain));
    } catch {
      throw Error("Cópia inválida ou frase incorreta.");
    }
    const fresh = items.filter((r) => !get(r.id));
    state.relations = all().concat(fresh);
    await box.save();
    changed();
    return fresh.length;
  }
  return {
    all,
    get,
    offer,
    join,
    agree,
    decline,
    send,
    rotate,
    end,
    cancel,
    forget,
    sync,
    backup,
    restore,
  };
}
export type { Relation };
