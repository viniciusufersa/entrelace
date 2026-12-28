// Compara o servidor local com um intermediário HTTP de ensaio. Não mede TLS.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const bind = async (server: ReturnType<typeof createServer>) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Endereço local inválido.");
  return address.port;
};
const close = async (server: ReturnType<typeof createServer>) => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
};
const reservation = createServer();
const port = await bind(reservation);
await close(reservation);
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["apps/server/main.ts"], {
  env: {
    ...process.env,
    PORT: String(port),
    DB_PATH: join(mkdtempSync(join(tmpdir(), "transport-")), "test.sqlite"),
  },
  stdio: ["ignore", "pipe", "ignore"],
});
const proxy = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const upstream = await fetch(`${origin}/challenge`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(3000),
    });
    res.writeHead(upstream.status, { "Content-Type": "application/json" });
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    res.writeHead(502);
    res.end();
  }
});
let proxyStarted = false;
try {
  await once(child.stdout, "data", { signal: AbortSignal.timeout(10000) });
  const proxyOrigin = `http://127.0.0.1:${await bind(proxy)}`;
  proxyStarted = true;
  const request = async (url: string) => {
    const response = await fetch(`${url}/challenge`, {
      method: "POST",
      headers: { Origin: url, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(3000),
    });
    await response.arrayBuffer();
    if (!response.ok) throw Error(`Resposta ${response.status}`);
  };
  const measure = async (url: string) => {
    for (let i = 0; i < 10; i++) await request(url);
    const times = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      await request(url);
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { successful: times.length, p50: times[50], p95: times[95] };
  };
  const direct = await measure(origin);
  const intermediary = await measure(proxyOrigin);
  await close(proxy);
  proxyStarted = false;
  let failedProxy = false;
  try {
    await request(proxyOrigin);
  } catch {
    failedProxy = true;
  }
  await request(origin);
  console.log(
    JSON.stringify(
      {
        scope: "HTTP em loopback, desafio sintético. TLS e redes externas não foram medidos.",
        direct,
        intermediary,
        proxyFailureObserved: failedProxy,
        directAfterFailure: true,
      },
      null,
      2,
    ),
  );
} finally {
  if (proxyStarted) await close(proxy);
  child.kill();
}
