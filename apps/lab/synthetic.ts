import { generate, seal, open, authentic, evidence, repeated } from "../../packages/crypto.ts";
export async function demonstration() {
  const [a, b, other] = await Promise.all([generate("ana"), generate("bia"), generate("ana")]);
  const text = "Encontro às 15h.";
  const envelope = await seal(a, b.device, text);
  const details = evidence(envelope, "sent");
  const valid = await authentic(envelope, a.device);
  const opened = await open(b, a.device, envelope);
  if (!valid || opened !== text) throw Error("Controle positivo inválido");
  const changed = {
    ...envelope,
    body: (envelope.body[0] === "A" ? "B" : "A") + envelope.body.slice(1),
  };
  const alteredAccepted = await authentic(changed, a.device);
  const replacementAccepted = await authentic(envelope, other.device);
  const seen = [`${envelope.sender}.${envelope.id}`];
  const duplicate = repeated(seen, envelope);
  const fresh = await seal(a, b.device, text);
  return {
    // Envelope público, igual ao que passaria pelo servidor.
    envelope,
    id: envelope.id,
    encBytes: details.encBytes,
    bodyBytes: details.bodyBytes,
    bytes: details.bytes,
    cipher: envelope.body,
    opened,
    valid,
    alteredAccepted,
    replacementAccepted,
    duplicate,
    independent: fresh.enc !== envelope.enc,
    staticRecipient: fresh.recipient === envelope.recipient,
  };
}
