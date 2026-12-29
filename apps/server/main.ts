import { query, prove } from "../../packages/transparency.ts";
import { identityEvents } from "./store.ts";
import { action as channelAction } from "../../packages/channel.ts";
import { channel, people, blockChannel } from "./store.ts";
import { createServer, type IncomingMessage } from "node:http";
import { loadAssets, protect } from "./policy.ts";
import { WebSocketServer, type WebSocket } from "ws";
import { ZodError } from "zod";
import { commands, preferences, reportInput } from "../../packages/schema.ts";
import { introduction, decision, recover } from "../../packages/directory.ts";
import { target as consentTarget, validAccept, validRequest } from "../../packages/consent.ts";
import { difficulty } from "../../packages/work.ts";
import { operation } from "../../packages/relay.ts";
import { challenge, paused, record, redeem, sweep, take, takeIngress } from "./limits.ts";
import { authentic, fingerprint } from "../../packages/crypto.ts";
import { derive, hash, matches, token } from "./auth.ts";
import {
  account,
  acknowledge,
  boxes,
  changePassword,
  continuityOf,
  create,
  enqueue,
  erase,
  expire,
  inbox,
  lastPin,
  replace,
  report,
  summary,
} from "./store.ts";
const port = Number(process.env.PORT ?? 4173);
const host = `127.0.0.1:${port}`;
const origin = `http://${host}`;
// Com SERVE_CLIENT=0 o processo entrega apenas dados. O cliente vem do iniciador verificado.
const assets = process.env.SERVE_CLIENT === "0" ? new Map() : loadAssets("dist");
// O mapa guarda o digest do token. Uma leitura da memória não entrega credenciais reutilizáveis.
type Session = { name: string; until: number; seen: number; ws?: WebSocket };
const idle = 30 * 60000;
const live = (s: Session) => s.until > Date.now() && s.seen + idle > Date.now();
const sessions = new Map<string, Session>();
class Failure extends Error {
  status: number;
  constructor(status: number) {
    super();
    this.status = status;
  }
}
function revoke(name: string) {
  for (const [key, s] of sessions)
    if (s.name === name) {
      sessions.delete(key);
      s.ws?.close(4001);
    }
}
function session(key: string) {
  const s = sessions.get(hash(key));
  if (!s || !live(s)) throw new Failure(401);
  s.seen = Date.now();
  return s;
}
function notify(name: string) {
  for (const s of sessions.values()) if (s.name === name && live(s)) s.ws?.send("sync");
}
function allowed(req: IncomingMessage, auth = false) {
  return takeIngress(`${req.socket.remoteAddress}/${auth}`, auth ? 20 : 900);
}
function limit(category: string, subject: string, max: number, period?: number) {
  if (!take(`${category}/${subject}`, max, period)) throw new Failure(429);
}
expire();
setInterval(() => {
  sweep();
  expire();
  for (const s of sessions.values()) if (!live(s)) revoke(s.name);
}, 60000).unref();
let activeDerivations = 0;
async function confirmed(name: string, password: string, address: string) {
  if (paused(name, address)) throw new Failure(429);
  if (activeDerivations >= 3) throw new Failure(429);
  activeDerivations++;
  try {
    const u = account(name);
    const ok = !!u && (await matches(password, u.salt, u.digest));
    if (!record(name, address, ok)) throw new Failure(429);
    if (!ok || account(name)?.digest !== u.digest) throw new Failure(403);
    return u;
  } finally {
    activeDerivations--;
  }
}
async function authenticate(action: string, input: unknown, address: string) {
  if (activeDerivations >= 3) throw new Failure(429);
  activeDerivations++;
  try {
    if (action === "target") {
      const { name, code } = commands.target.parse(input);
      if (paused(name, address)) throw new Failure(429);
      const target = people.route(name);
      const ok = !!target && account(target)?.recovery === hash(code);
      if (!record(name, address, ok)) throw new Failure(429);
      if (!ok) throw new Failure(401);
      return { route: target, pin: lastPin(target) };
    }
    if (action === "login") {
      const { name: access, password } = commands.login.parse(input);
      // A pausa vale também para acessos inexistentes e não revela quais existem.
      if (paused(access, address)) throw new Failure(429);
      const name = people.route(access) ?? "";
      const u = account(name);
      const ok = await matches(password, u?.salt ?? token(), u?.digest ?? token());
      if (!record(access, address, ok && !!u?.device)) throw new Failure(429);
      const latest = account(name);
      if (
        !ok ||
        !u?.device ||
        people.route(access) !== name ||
        latest?.digest !== u.digest ||
        latest.device?.verify !== u.device.verify ||
        latest.device.kem !== u.device.kem
      )
        throw new Failure(401);
      revoke(name);
      const key = token();
      sessions.set(hash(key), { name, until: Date.now() + 8 * 3600000, seen: Date.now() });
      return { token: key, device: u.device };
    }
    const data = action === "register" ? commands.register.parse(input) : recover.parse(input);
    const { device, password, recovery } = data;
    const salt = token();
    const digest = (await derive(password, salt)).toString("base64");
    if ("code" in data) {
      if (
        people.route(data.name) !== device.name ||
        people.route(data.access) ||
        account(device.name)?.recovery !== hash(data.code)
      )
        throw new Failure(401);
      if (people.retired(data.access)) throw new Failure(409);
      replace(device.name, device, salt, digest, hash(recovery), data.access, data.continuity);
      revoke(device.name);
    } else if (!create(device, salt, digest, hash(recovery), data.access, data.alias))
      throw new Failure(409);
    return {};
  } finally {
    activeDerivations--;
  }
}
async function route(req: IncomingMessage) {
  if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json")
    throw new Failure(403);
  const action = req.url?.slice(1) ?? "";
  const address = req.socket.remoteAddress ?? "";
  const auth = ["register", "login", "recover", "target"].includes(action);
  if (!allowed(req, auth || ["revoke", "password", "erase"].includes(action)))
    throw new Failure(429);
  if (action === "register") limit("signup", address, 10);
  let body = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    body += chunk;
    if (body.length > (["channel", "relay"].includes(action) ? 32000 : 12000))
      throw new Failure(413);
  }
  const input = JSON.parse(body);
  if (action === "challenge") {
    commands.challenge.parse(input);
    return { challenge: challenge(), difficulty };
  }
  if (action === "relay") {
    // Uma sessão ligaria a caixa à conta. O pedido é recusado em vez de ignorar o cabeçalho.
    if (req.headers.authorization !== undefined || req.headers.cookie !== undefined)
      throw new Failure(400);
    const op = operation.parse(input);
    if (op.op === "create") {
      limit("mailbox", address, 40);
      if (!redeem(op.work)) throw new Failure(403);
    }
    if (op.op === "put") limit("parcel", hash(op.box), 60);
    const result = boxes.handle(op);
    if (!result) throw new Failure(404);
    if ("full" in result) throw new Failure(409);
    return result;
  }
  if (action === "register" && !redeem(commands.register.parse(input).work)) throw new Failure(403);
  if (auth) return authenticate(action, input, address);
  const key = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? "";
  const { name } = session(key);
  switch (action) {
    case "directory":
      commands.inbox.parse(input);
      return people.list(name);
    case "preferences": {
      limit(action, name, 8);
      if (!people.configure(name, preferences.parse(input))) throw new Failure(409);
      for (const p of people.list(name).peers) notify(String(p.peer));
      break;
    }
    case "issue":
      commands.inbox.parse(input);
      limit(action, name, 5);
      return people.issue(name);
    case "cancel":
      commands.inbox.parse(input);
      people.revoke(name);
      break;
    case "introduce": {
      limit(action, name, 10);
      limit("discovery", address, 60);
      const data = introduction.parse(input);
      const own = account(name)?.device;
      const expected =
        "invite" in data
          ? await consentTarget("invite", data.invite)
          : await consentTarget("username", data.username);
      if (!own || data.proof.target !== expected || !(await validRequest(data.proof, own)))
        throw new Failure(403);
      session(key);
      const subject = people.introduce(name, data);
      if (subject) notify(subject);
      // Usuário inexistente, oculto ou já relacionado recebe a mesma resposta de um pedido aceito.
      else if ("invite" in data) throw new Failure(404);
      break;
    }
    case "decide": {
      const data = decision.parse(input);
      if (data.action === "accept") {
        const own = account(name)?.device;
        const requester = account(data.peer)?.device;
        const request = people.pending(name, data.peer, data.id);
        if (!own || !requester || !request) throw new Failure(409);
        if (!(await validAccept(request, data.proof, requester, own))) throw new Failure(403);
        session(key);
      }
      if (!people.decide(name, data, () => blockChannel(name, data.peer))) throw new Failure(409);
      notify(data.peer);
      break;
    }
    case "report": {
      limit(action, name, 5, 24 * 3600000);
      const data = reportInput.parse(input);
      if (!people.related(name, data.peer)) throw new Failure(404);
      report(data);
      break;
    }
    case "export":
      commands.export.parse(input);
      limit(action, name, 3);
      return summary(name);
    case "channel": {
      const op = channelAction.parse(input);
      if (op.op !== "list" && !people.accepted(name, op.peer)) throw new Failure(403);
      const result = channel(name, op);
      if (!result) throw new Failure(409);
      if (Array.isArray(result))
        return result.filter((c) => c.closed || people.accepted(name, c.peer));
      if (op.op !== "list" && op.op !== "reserve") notify(op.peer);
      return {};
    }
    case "logout":
      commands.logout.parse(input);
      revoke(name);
      break;
    case "identity": {
      const { name: subject, prior } = query.parse(input);
      if (!people.readable(name, subject)) throw new Failure(404);
      const user = account(subject);
      if (!user) throw new Failure(404);
      const entries = identityEvents(subject);
      const proof = await prove(entries, prior > entries.length ? 0 : prior);
      session(key);
      if (!people.readable(name, subject) || identityEvents(subject).length !== entries.length)
        throw new Failure(409);
      return { device: user.device, ...proof, continuity: continuityOf(subject) };
    }
    case "inbox": {
      commands.inbox.parse(input);
      const mail = inbox(name);
      return {
        ...mail,
        messages: mail.messages.filter((m: { from: string }) => people.accepted(name, m.from)),
      };
    }
    case "send": {
      const e = commands.send.parse(input);
      const sender = account(name)?.device;
      const peer = account(e.to)?.device;
      if (
        !people.accepted(name, e.to) ||
        !sender ||
        !peer ||
        e.from !== name ||
        e.to === name ||
        !(await authentic(e, sender)) ||
        e.recipient !== (await fingerprint(peer))
      )
        throw new Failure(403);
      session(key);
      const target = account(e.to)?.device;
      if (
        !people.accepted(name, e.to) ||
        target?.kem !== peer.kem ||
        target.verify !== peer.verify ||
        !enqueue(e)
      )
        throw new Failure(409);
      notify(e.to);
      break;
    }
    case "ack": {
      const src = acknowledge(commands.ack.parse(input).id, name);
      if (!src) throw new Failure(404);
      notify(src);
      break;
    }
    case "revoke": {
      const u = await confirmed(name, commands.revoke.parse(input).password, address);
      session(key);
      replace(name, null, u.salt, u.digest, u.recovery);
      revoke(name);
      break;
    }
    case "password": {
      const { password, next } = commands.password.parse(input);
      await confirmed(name, password, address);
      const salt = token();
      const digest = (await derive(next, salt)).toString("base64");
      session(key);
      changePassword(name, salt, digest);
      revoke(name);
      break;
    }
    case "erase": {
      await confirmed(name, commands.erase.parse(input).password, address);
      session(key);
      const peers = erase(name);
      revoke(name);
      if (peers) for (const p of peers) notify(p);
      break;
    }
    default:
      throw new Failure(404);
  }
  return {};
}
const server = createServer(async (req, res) => {
  protect(res, host);
  try {
    if (req.headers.host !== host) throw new Failure(403);
    const asset = assets.get(req.url ?? "");
    if (req.method === "GET" && asset) {
      res.setHeader("Content-Type", asset.type);
      res.end(asset.data);
      return;
    }
    if (req.method !== "POST") throw new Failure(404);
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(await route(req)));
  } catch (err) {
    res.statusCode =
      err instanceof Failure
        ? err.status
        : err instanceof SyntaxError || err instanceof ZodError
          ? 400
          : 500;
    res.end("{}");
  }
});
const maxWaiting = 50;
let waiting = 0;
const ws = new WebSocketServer({ noServer: true, maxPayload: 128, perMessageDeflate: false });
server.on("upgrade", (req, socket, head) => {
  if (
    req.headers.host !== host ||
    req.headers.origin !== origin ||
    req.url !== "/events" ||
    waiting >= maxWaiting ||
    !allowed(req)
  )
    return socket.destroy();
  ws.handleUpgrade(req, socket, head, (client) => {
    client.on("error", () => client.terminate());
    waiting++;
    let counted = true;
    const settle = () => {
      if (counted) waiting--;
      counted = false;
    };
    client.once("close", settle);
    const timer = setTimeout(() => client.terminate(), 5000);
    client.once("message", (raw) => {
      clearTimeout(timer);
      settle();
      try {
        const s = session(raw.toString());
        s.ws?.close(4001);
        s.ws = client;
        client.send("sync");
        client.on("message", () => client.close(1008));
      } catch {
        client.close(4001);
      }
    });
  });
});
server.listen(port, "127.0.0.1", () => console.log(origin));
