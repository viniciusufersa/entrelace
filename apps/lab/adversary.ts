import { generateParty, inbox, openFrom, sealTo } from "../../packages/relay.ts";
import { version } from "../../packages/version.ts";
import { resultSchema, type ResearchResult } from "./research-contract.ts";

async function refused(operation: () => Promise<unknown>) {
  try {
    await operation();
    return false;
  } catch {
    return true;
  }
}

// Somente chaves geradas nesta execução. O resultado nunca inclui chaves ou envelopes.
export async function adversary(persistent: boolean): Promise<ResearchResult> {
  const start = performance.now();
  const [sender, receiver, renewed] = await Promise.all([
    generateParty(),
    generateParty(),
    generateParty(),
  ]);
  const box = inbox().box;
  const text = { id: crypto.randomUUID(), type: "text", text: "Mensagem sintética" } as const;
  const old = await sealTo(sender, receiver.party, box, text);
  const copy = structuredClone(receiver);
  const before = await openFrom(copy, box, old, sender.party);
  if (before.type !== "text" || before.text !== text.text) throw Error("Controle positivo falhou.");
  const seen = new Set([before.id]);
  const duplicate = seen.has((await openFrom(copy, box, old, sender.party)).id);
  const wrongBox = await refused(() => openFrom(copy, inbox().box, old, sender.party));
  const changed = { ...old, body: (old.body[0] === "A" ? "B" : "A") + old.body.slice(1) };
  const tampered = await refused(() => openFrom(copy, box, changed, sender.party));
  const next = await sealTo(sender, renewed.party, box, { ...text, id: crypto.randomUUID() });
  const honest = await openFrom(renewed, box, next, sender.party);
  if (honest.type !== "text" || honest.text !== text.text) throw Error("Renovação inválida.");
  const oldCannotOpen = await refused(() => openFrom(copy, box, next, sender.party));
  const capturedNew = persistent ? structuredClone(renewed) : null;
  const persistentOpens = capturedNew
    ? (await openFrom(capturedNew, box, next, sender.party)).type === "text"
    : false;
  const oldStillOpens = (await openFrom(copy, box, old, sender.party)).type === "text";
  return resultSchema.parse({
    schema: 1,
    experiment: "adversary",
    kind: "measured",
    provenance: {
      version,
      source: "packages/relay.ts · perfil v3",
      sha256: typeof LAB_RELAY_HASH === "string" ? LAB_RELAY_HASH : null,
      environment: "Navegador ou Node local · participantes descartáveis",
    },
    events: [
      { name: "Estabelecimento", detail: "Mensagem selada para a identidade inicial." },
      { name: "Exposição", detail: "Cópia sintética abriu a mensagem capturada." },
      { name: "Renovação", detail: "Novo destinatário e novo envelope verificados." },
      {
        name: "Após renovação",
        detail: persistent
          ? "O adversário também recebeu uma cópia da nova chave."
          : "A cópia antiga foi testada contra o novo envelope.",
      },
    ],
    metrics: [{ name: "Duração total", value: performance.now() - start, unit: "ms" }],
    controls: [
      { name: "Chave antiga ainda abre a mensagem antiga", passed: oldStillOpens },
      { name: "Caixa divergente recusada", passed: wrongBox },
      { name: "Envelope adulterado recusado", passed: tampered },
      { name: "Repetição identificada pelo conjunto local", passed: duplicate },
      { name: "Cópia antiga não abre o novo envelope", passed: oldCannotOpen },
      { name: "Cópia nova abre o novo envelope", passed: persistentOpens },
    ].slice(0, persistent ? 6 : 5),
    limitations: [
      "O conjunto de identificadores é um controle local do ensaio.",
      "A renovação v3 troca a chave da relação. O histórico capturado permanece acessível.",
      "O cenário não demonstra segurança contra adversário ativo ou comprometimento do cliente.",
    ],
  });
}
