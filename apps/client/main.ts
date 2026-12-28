// Iniciador local. Confere a versão assinada antes de servir e repassa apenas dados ao servidor.
// Uso: node apps/client/main.ts <pasta da versão> <impressão da chave pública>
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, request as plain, type IncomingMessage } from "node:http";
import { request as secure } from "node:https";
import { join } from "node:path";
import { pipeline } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { check } from "../../research/release.ts";
import { loadAssets, protect } from "../server/policy.ts";
const [, , release, pin] = process.argv;
if (!release || !pin) throw Error("Informe a pasta da versão e a impressão da chave pública.");
const port = Number(process.env.CLIENT_PORT ?? 4174);
const folder = process.env.CLIENT_DIR ?? "dist";
const upstream = new URL(process.env.SERVER ?? "http://127.0.0.1:4173");
if (
  upstream.protocol !== "https:" &&
  !(upstream.protocol === "http:" && upstream.hostname === "127.0.0.1")
)
  throw Error("Servidor remoto exige HTTPS.");
check(folder, release, pin, process.argv[4]);
const assets = loadAssets(folder);
const { sums } = JSON.parse(readFileSync(join(release, "manifest.json"), "utf8"));
// Confere os bytes em memória, que são os servidos. Mudanças posteriores no disco não têm efeito.
for (const { file, data } of assets.values())
  if (createHash("sha256").update(data).digest("hex") !== sums[file])
    throw Error(`Artefato alterado durante a leitura: ${file}`);
const host = `127.0.0.1:${port}`;
const origin = `http://${host}`;
const maxBody = 40000;
const local = (req: IncomingMessage) => req.headers.host === host && req.headers.origin === origin;
const server = createServer((req, res) => {
  protect(res, host);
  const asset = assets.get(req.url ?? "");
  if (req.method === "GET" && asset && req.headers.host === host) {
    res.setHeader("Content-Type", asset.type);
    res.end(asset.data);
    return;
  }
  if (req.method !== "POST" || !local(req) || !/^\/[a-z]{2,20}$/.test(req.url ?? "")) {
    res.statusCode = 403;
    res.end("{}");
    return;
  }
  const send = upstream.protocol === "https:" ? secure : plain;
  const out = send(
    new URL(req.url ?? "", upstream),
    {
      method: "POST",
      headers: {
        "Content-Type": req.headers["content-type"] ?? "",
        Origin: upstream.origin,
        ...(req.headers.authorization ? { Authorization: req.headers.authorization } : {}),
      },
      timeout: 12000,
    },
    (answer) => {
      // Só o estado e o corpo JSON atravessam. Cabeçalhos do servidor não chegam à página.
      res.statusCode = answer.statusCode ?? 502;
      res.setHeader("Content-Type", "application/json");
      // Se a resposta parar no meio, a conexão com a página também termina. Com pipe ela ficaria presa.
      pipeline(answer, res, () => {});
    },
  );
  out.on("timeout", () => out.destroy());
  out.on("error", () => {
    if (res.headersSent) return res.destroy();
    res.statusCode = 502;
    res.end("{}");
  });
  let size = 0;
  req.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size > maxBody) {
      out.destroy();
      req.destroy();
    }
  });
  req.pipe(out);
});
const sockets = new WebSocketServer({ noServer: true, maxPayload: 128, perMessageDeflate: false });
server.on("upgrade", (req, socket, head) => {
  if (!local(req) || req.url !== "/events") return socket.destroy();
  sockets.handleUpgrade(req, socket, head, (page) => {
    const target = new URL("/events", upstream);
    target.protocol = upstream.protocol === "https:" ? "wss:" : "ws:";
    const remote = new WebSocket(target, { origin: upstream.origin, maxPayload: 128 });
    const waiting: string[] = [];
    remote.on("open", () => {
      for (const m of waiting.splice(0)) remote.send(m);
    });
    page.on("message", (m) => {
      if (remote.readyState === WebSocket.OPEN) remote.send(m.toString());
      else if (waiting.length < 2) waiting.push(m.toString());
    });
    // Da rede chega somente o aviso de sincronização.
    remote.on("message", (m) => {
      if (m.toString() === "sync") page.send("sync");
    });
    const finish = (code: number) => page.close(code === 4001 ? 4001 : 1000);
    remote.on("close", finish);
    remote.on("error", () => page.close(1011));
    page.on("error", () => page.terminate());
    page.on("close", () => remote.close());
  });
});
server.listen(port, "127.0.0.1", () =>
  console.log(`${origin} · cliente verificado · dados em ${upstream.origin}`),
);
