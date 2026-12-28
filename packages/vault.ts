import type { Relation, RelayObservation } from "./relation.ts";
import type { Consent } from "./consent.ts";
import type { Checkpoint } from "./transparency.ts";
import type { Conversation, Observation } from "./channel.ts";
import { bytes, encode, decode, type Keys, type evidence } from "./crypto.ts";
import type { Identity } from "./schema.ts";
export type Message = {
  id: string;
  peer: string;
  mls?: Observation;
  relay?: RelayObservation;
  checkpoint?: Checkpoint;
  proof?: ReturnType<typeof evidence>;
  unread?: boolean;
  text: string;
  time: number;
  status: "Pendente" | "Enviada" | "Recebida" | "Entregue";
};
export type State = {
  keys: Keys;
  contacts: Identity[];
  messages: Message[];
  seen: string[];
  history: boolean;
  revisionRequired?: boolean;
  sessions?: Conversation[];
  checkpoints?: Checkpoint[];
  // Consentimento 0.8. anchor é público. targets são digests de convites e usuários emitidos aqui.
  anchor?: string | null;
  targets?: string[];
  requests?: { id: string; time: number }[];
  consents?: Consent[];
  blocked?: string[];
  relations?: Relation[];
};
type Guard = { iv: string; tag: string };
type RecordData = { iv: string; salt: string; data: string; guard?: Guard };
export async function keyFor(phrase: string, salt: string) {
  const base = await crypto.subtle.importKey("raw", bytes(phrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: decode(salt) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function storage(name: string, value?: RecordData | null, expected?: string) {
  return new Promise<RecordData | undefined>((resolve, reject) => {
    const request = indexedDB.open("entrelace", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("devices");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("devices", value === undefined ? "readonly" : "readwrite", {
        durability: "strict",
      });
      const store = tx.objectStore("devices");
      const read = store.get(name);
      const ref = `revision:${name}`;
      const guard = store.get(ref);
      let conflict = false;
      read.onsuccess = () => {
        if (value === undefined) return;
        if (read.result?.iv !== expected) {
          conflict = true;
          tx.abort();
          return;
        }
        if (value === null) {
          store.delete(name);
          store.delete(ref);
        } else {
          const { guard: marker, ...record } = value;
          const put = store.put(record, name);
          put.onsuccess = () => store.put(marker, ref);
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve(read.result ? { ...read.result, guard: guard.result } : undefined);
      };
      tx.onabort = () => {
        db.close();
        reject(
          Error(
            conflict
              ? "Cofre alterado em outra aba. Entre novamente."
              : "Falha ao gravar o cofre local.",
          ),
        );
      };
    };
  });
}

export async function vault(name: string, phrase: string, keys?: Keys) {
  const record = await storage(name);
  let expected = record?.iv;
  const salt =
    (!keys ? record?.salt : undefined) ?? encode(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const key = await keyFor(phrase, salt);
  const params = { name: "AES-GCM", additionalData: bytes(name) };
  let state: State;
  if (keys) state = { keys, contacts: [], messages: [], seen: [], history: true };
  else if (record) {
    try {
      state = JSON.parse(
        new TextDecoder().decode(
          await crypto.subtle.decrypt(
            { ...params, iv: decode(record.iv) },
            key,
            decode(record.data),
          ),
        ),
      );
    } catch {
      throw Error("Frase local incorreta ou cofre danificado.");
    }
  } else throw Error("Dispositivo ausente. Use a recuperação de conta.");
  state.sessions ??= [];
  state.checkpoints ??= [];
  state.anchor ??= null;
  state.targets ??= [];
  state.requests ??= [];
  state.consents ??= [];
  state.blocked ??= [];
  state.relations ??= [];
  let interrupted = false;
  if (record && !keys && (record.guard || state.revisionRequired)) {
    try {
      if (!record.guard) throw Error("Referência ausente.");
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: decode(record.guard.iv),
          additionalData: bytes(JSON.stringify(["revision", name, record.iv])),
        },
        key,
        decode(record.guard.tag),
      );
    } catch {
      interrupted = true;
      state.sessions = state.sessions.map(({ peer, sid, version, pin, seq, epoch }) => ({
        peer,
        sid,
        version,
        pin,
        seq,
        epoch,
        phase: "blocked",
      }));
    }
  }
  state.revisionRequired = true;
  let committed = structuredClone(state);
  async function save() {
    const prior = expected;
    const nextState = structuredClone(state);
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        { ...params, iv },
        key,
        bytes(JSON.stringify({ ...state, messages: state.history ? state.messages : [] })),
      );
      const next = encode(iv.buffer);
      const guardIv = crypto.getRandomValues(new Uint8Array(12));
      const tag = await crypto.subtle.encrypt(
        {
          name: "AES-GCM",
          iv: guardIv,
          additionalData: bytes(JSON.stringify(["revision", name, next])),
        },
        key,
        new Uint8Array(),
      );
      await storage(
        name,
        {
          data: encode(data),
          iv: next,
          salt,
          guard: { iv: encode(guardIv.buffer), tag: encode(tag) },
        },
        prior,
      );
      expected = next;
      committed = nextState;
    } catch (error) {
      Object.assign(state, structuredClone(committed));
      throw error;
    }
  }
  return { state, save, interrupted, erase: () => storage(name, null, expected) };
}
