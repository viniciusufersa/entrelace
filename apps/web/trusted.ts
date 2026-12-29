// Única política Trusted Types permitida pela CSP. Aceita somente os workers do próprio cliente.
type Policy = { createScriptURL(url: string): unknown };
type Factory = {
  createPolicy(name: string, rules: { createScriptURL(url: string): string }): Policy;
};
const allowed = ["/worker.js", "/sessions-worker.js", "/adversary-worker.js"];
function createScriptURL(url: string) {
  if (!allowed.includes(url)) throw TypeError("Script não permitido.");
  return url;
}
const factory = (globalThis as { trustedTypes?: Factory }).trustedTypes;
const policy = factory?.createPolicy("entrelace", { createScriptURL }) ?? { createScriptURL };
export const script = (url: string) => policy.createScriptURL(url) as string;
