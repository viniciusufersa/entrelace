import {
  accept,
  continues,
  request,
  target,
  validAccept,
  validRequest,
} from "../../packages/consent.ts";
import { fingerprint } from "../../packages/crypto.ts";
import type { Person } from "../../packages/directory.ts";
import type { Identity } from "../../packages/schema.ts";
import type { vault } from "../../packages/vault.ts";

type Box = Awaited<ReturnType<typeof vault>>;
const week = 7 * 86400000;
export function consents(box: Box) {
  const { state } = box;
  const own = state.keys.device;
  const anchor = () => state.anchor ?? null;
  const stored = (peer: string) => state.consents?.find((c) => c.peer === peer);
  const blocked = (peer: string) => !!state.blocked?.includes(peer);
  async function register(kind: "invite" | "username", value: string) {
    const digest = await target(kind, value);
    if (state.targets?.includes(digest)) return;
    state.targets = (state.targets ?? []).concat(digest).slice(-20);
    await box.save();
  }
  async function solicit(kind: "invite" | "username", value: string) {
    const proof = await request(state.keys, await target(kind, value), anchor());
    state.requests = (state.requests ?? [])
      .filter((r) => r.time > Date.now() - week)
      .concat({ id: proof.id, time: Date.now() });
    await box.save();
    return proof;
  }
  async function dismiss(id: string) {
    state.requests = state.requests?.filter((r) => r.id !== id);
    await box.save();
  }
  function waiting(people: readonly Person[]) {
    return (state.requests ?? []).filter(
      (r) =>
        r.time > Date.now() - week &&
        !people.some((p) => p.id === r.id) &&
        !state.consents?.some((c) => c.id === r.id),
    ).length;
  }
  // O pedido precisa ser assinado pela identidade exibida e citar um convite ou usuário deste cofre.
  async function genuine(person: Person, device: Identity) {
    return (
      person.peer === device.name &&
      !blocked(device.name) &&
      !!person.request &&
      person.request.id === person.id &&
      !!state.targets?.includes(person.request.target) &&
      (await validRequest(person.request, device))
    );
  }
  async function agree(person: Person, device: Identity) {
    if (!person.request || !(await genuine(person, device)))
      throw Error("Pedido sem prova válida. Recuse e solicite outro convite.");
    return accept(state.keys, device, person.request, anchor());
  }
  async function valid(person: Person, device: Identity) {
    const { request: r, accept: a } = person;
    if (
      !r ||
      !a ||
      r.id !== person.id ||
      person.status !== "accepted" ||
      person.peer !== device.name
    )
      return false;
    if (person.outgoing)
      return !!state.requests?.some((x) => x.id === r.id) && validAccept(r, a, own, device);
    return !!state.targets?.includes(r.target) && validAccept(r, a, device, own);
  }
  async function keep(person: Person, device: Identity) {
    if (person.peer !== device.name || blocked(device.name) || person.status !== "accepted")
      return false;
    const current = stored(device.name);
    const pin = await fingerprint(device);
    if (current?.id === person.id)
      return current.pin === pin && current.outgoing === person.outgoing;
    if (!(await valid(person, device))) return false;
    if (!person.request || !person.accept) return false;
    state.consents = (state.consents ?? [])
      .filter((c) => c.peer !== device.name)
      .concat({
        peer: device.name,
        id: person.id,
        pin,
        anchor: (person.outgoing ? person.accept : person.request).anchor,
        outgoing: person.outgoing,
        request: person.request,
        accept: person.accept,
      });
    await box.save();
    return true;
  }
  const authorized = (person: Person | undefined) =>
    person?.status === "accepted" &&
    !blocked(person.peer) &&
    stored(person.peer)?.id === person.id &&
    stored(person.peer)?.outgoing === person.outgoing;
  async function block(peer: string) {
    state.blocked = [...new Set([...(state.blocked ?? []), peer])];
    state.consents = state.consents?.filter((c) => c.peer !== peer);
    await box.save();
  }
  async function continued(device: Identity, records: Parameters<typeof continues>[1]) {
    const prior = stored(device.name);
    return !!prior && continues(device.name, records, prior, await fingerprint(device));
  }
  return {
    register,
    solicit,
    dismiss,
    waiting,
    genuine,
    agree,
    keep,
    authorized,
    block,
    blocked,
    stored,
    continued,
  };
}
