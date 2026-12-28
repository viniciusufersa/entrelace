import {
  channels,
  frame,
  type Frame,
  type View,
  type Action,
  type Conversation,
  type Observation,
} from "../../packages/channel.ts";
import { participant } from "../lab/mls/participant.ts";
import type { vault } from "../../packages/vault.ts";
import { bytes, fingerprint } from "../../packages/crypto.ts";
import type { Identity } from "../../packages/schema.ts";

type Box = Awaited<ReturnType<typeof vault>>;
type Command = (action: Action) => Promise<unknown>;
export function sessions(
  box: Box,
  call: Command,
  verify: (peer: Identity) => Promise<boolean>,
  visible: (name: string) => boolean,
  changed: () => void,
) {
  const { state } = box;
  const mine = state.keys.device.name;
  const local = (peer: string) => state.sessions?.find((s) => s.peer === peer);
  const list = async () => channels.parse(await call({ op: "list" }));
  const remote = async (peer: string) => (await list()).find((v) => v.peer === peer);
  async function save(c: Conversation) {
    state.sessions = (state.sessions ?? []).filter((s) => s.peer !== c.peer).concat(c);
    await box.save();
    changed();
  }
  function empty(peer: string, sid: string, phase: Conversation["phase"], pin = ""): Conversation {
    return { peer, sid, phase, pin, version: 1, seq: 0, epoch: 0 };
  }
  async function stop(peer: string, sid: string) {
    await save(empty(peer, sid, "blocked"));
    throw Error(
      "Continuidade MLS perdida. Encerre a sessão e confira a identidade do contato antes de reiniciar.",
    );
  }
  async function flush(c: Conversation) {
    const f = c.outbox;
    if (!f) return;
    await call({ op: "publish", peer: c.peer, frame: f });
    const sent = state.messages.find((m) => m.id === f.id && m.mls?.sid === c.sid);
    if (sent) sent.status = "Enviada";
    delete c.outbox;
    await save(c);
  }
  async function reconcile(peer: Identity, v?: View) {
    const name = peer.name;
    const previous = local(name);
    if (!v) {
      if (previous && previous.phase !== "blocked") await stop(name, previous.sid);
      return;
    }
    if (v.diverged) {
      if (previous?.phase === "blocked" && previous.sid === v.sid) return;
      return stop(name, v.sid);
    }
    if (v.closed) {
      if (previous?.sid !== v.sid || !["legacy", "closed"].includes(previous.phase))
        await save(empty(name, v.sid, "closed"));
      return;
    }
    if (previous?.sid === v.sid && previous.phase === "blocked") return;
    if (!(await verify(peer))) return stop(name, v.sid);
    const pin = await fingerprint(peer);
    if (
      v.seq === 1 &&
      v.owner !== mine &&
      (!previous || previous.sid !== v.sid || previous.phase === "invited")
    ) {
      if (v.lock?.writer === mine || !v.incoming[0] || v.incoming[0].kind !== "offer")
        return stop(name, v.sid);
      if (previous?.sid !== v.sid) await save(empty(name, v.sid, "invited", pin));
      return;
    }
    if (!v.seq && v.owner !== mine) return;
    if (!previous || previous.sid !== v.sid || previous.pin !== pin || previous.version !== 1)
      return stop(name, v.sid);
    const c = structuredClone(previous);
    if (v.lock?.writer === mine && v.lock.ticket.id !== c.outbox?.id) return stop(name, v.sid);
    if (c.outbox) {
      if (v.lock?.ticket.id !== c.outbox.id && v.last !== c.outbox.id) return stop(name, v.sid);
      await flush(c);
      return reconcile(peer, await remote(name));
    }
    if (c.seq < v.seq - v.incoming.length || c.seq > v.seq) return stop(name, v.sid);
    let dirty = false;
    for (const m of state.messages)
      if (m.mls?.sid === c.sid && m.status === "Enviada" && m.mls.seq <= v.received) {
        m.status = "Entregue";
        dirty = true;
      }
    if (dirty) {
      await box.save();
      changed();
    }
    for (const f of v.incoming.sort((a, b) => a.seq - b.seq)) {
      if (f.seq === c.seq && c.ack?.id === f.id && c.ack.seq === f.seq) {
        await call({ op: "ack", peer: name, sid: c.sid, seq: f.seq, id: f.id });
        continue;
      }
      if (f.seq !== c.seq + 1) return stop(name, v.sid);
      let message: { text: string; mls: Observation } | undefined;
      try {
        message = await (await participant(state.keys, peer, c)).receive(f);
      } catch {
        return stop(name, v.sid);
      }
      if (message)
        state.messages.push({
          ...message,
          checkpoint: state.checkpoints?.find((x) => x.name === name),
          id: f.id,
          peer: name,
          time: Date.now(),
          status: "Recebida",
          unread: !visible(name),
        });
      c.seq = f.seq;
      c.ack = { seq: f.seq, id: f.id };
      await save(structuredClone(c));
      await call({ op: "ack", peer: name, sid: c.sid, seq: f.seq, id: f.id });
    }
  }
  async function sync(consented: (name: string) => boolean = () => true) {
    const views = await list();
    for (const p of state.contacts) {
      const v = views.find((x) => x.peer === p.name);
      if (!consented(p.name) && !v?.closed) continue;
      if (v || local(p.name)) await reconcile(p, v);
    }
  }
  async function transmit(peer: Identity, kind: Frame["kind"], text?: string) {
    if (kind === "message" && (!text?.trim() || bytes(text).length > 4096))
      throw Error("Use entre 1 e 4096 bytes de texto.");
    const name = peer.name;
    const v = await remote(name);
    const before = local(name);
    await reconcile(peer, v);
    const prior = local(name);
    if (before?.sid !== prior?.sid || before?.phase !== prior?.phase)
      throw Error("Perfil atualizado. Confira a sessão.");
    if (!(await verify(peer))) throw Error("Identidade alterada. Confira o contato.");
    const offer = kind === "welcome" ? v?.incoming[0] : undefined;
    if (
      kind === "offer"
        ? !!v && !v.closed
        : kind === "welcome"
          ? prior?.phase !== "invited" || !offer
          : prior?.phase !== "active" || prior.outbox
    )
      throw Error("Perfil indisponível. Confira a sessão MLS.");
    const c =
      kind === "offer"
        ? empty(name, crypto.randomUUID(), "waiting", await fingerprint(peer))
        : structuredClone(prior);
    if (!c) throw Error("Sessão ausente.");
    const ticket = { kind, sid: c.sid, seq: offer ? 2 : c.seq + 1, id: crypto.randomUUID() };
    const out: Frame = { ...ticket, v: 2, suite: 0xf00d, data: "" };
    await call({ op: "reserve", peer: name, ticket });
    try {
      const client = await participant(state.keys, peer, c);
      if (kind === "offer" || kind === "welcome") await client.establish(out, offer);
      else {
        const mls = await client.send(out, text);
        if (mls && text)
          state.messages.push({
            id: out.id,
            mls,
            checkpoint: state.checkpoints?.find((x) => x.name === name),
            peer: name,
            text,
            time: Date.now(),
            status: "Pendente",
          });
      }
      c.seq = out.seq;
      c.outbox = frame.parse(out);
      await save(structuredClone(c));
    } catch {
      throw Error(
        "Reserva MLS interrompida. Sincronize e encerre a sessão se a continuidade foi perdida.",
      );
    }
    try {
      await flush(c);
    } catch {
      throw Error("Operação MLS persistida. Sincronize para confirmar sem cifrar novamente.");
    }
  }
  async function close(name: string) {
    const c = local(name);
    if (!c) return;
    const view = await remote(name);
    if (view && view.sid !== c.sid) throw Error("Sessão alterada. Sincronize antes de encerrar.");
    if (view) await call({ op: "close", peer: name, sid: c.sid });
    await save(empty(name, c.sid, "closed"));
  }
  async function legacy(name: string) {
    const c = local(name);
    if (c?.phase !== "closed") throw Error("Encerre a sessão primeiro.");
    const view = await remote(name);
    if (!view?.closed || view.sid !== c.sid)
      throw Error("Confirme o estado remoto antes de trocar o perfil.");
    await save(empty(name, c.sid, "legacy"));
  }
  async function checkLegacy(peer: Identity) {
    await reconcile(peer, await remote(peer.name));
    const c = local(peer.name);
    if (c && c.phase !== "legacy")
      throw Error("Perfil alterado. Confira a sessão antes de enviar.");
  }
  return { local, sync, transmit, close, legacy, checkLegacy };
}
