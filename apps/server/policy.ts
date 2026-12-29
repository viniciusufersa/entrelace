import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerResponse } from "node:http";
const types: Record<string, string> = {
  "adversary-worker.js": "text/javascript",
  "index.html": "text/html",
  "main.js": "text/javascript",
  "sessions-worker.js": "text/javascript",
  "worker.js": "text/javascript",
  "style.css": "text/css",
  "manrope.woff2": "font/woff2",
  "font-license.txt": "text/plain",
  "licenses.txt": "text/plain",
};
export function loadAssets(folder: string) {
  return new Map(
    Object.entries(types).map(([file, type]) => [
      file === "index.html" ? "/" : `/${file}`,
      { file, type, data: readFileSync(join(folder, file)) },
    ]),
  );
}
export function protect(res: ServerResponse, host: string) {
  // Trusted Types restringe scripts dinâmicos aos workers da política entrelace.
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "worker-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    `connect-src 'self' ws://${host}`,
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types entrelace",
  ].join("; ");
  for (const [name, value] of Object.entries({
    "Content-Security-Policy": policy,
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  }))
    res.setHeader(name, value);
}
