// Compara referências recebidas por canais independentes.
// Uso: node research/witness.ts <arquivo> <impressão> <arquivo> <impressão>
import { compare, readPinned } from "./checkpoints.ts";

try {
  const [left, leftPin, right, rightPin] = process.argv.slice(2);
  if (!left || !leftPin || !right || !rightPin || process.argv.length !== 6)
    throw Error("Argumentos inválidos.");
  const result = compare(readPinned(left, leftPin), readPinned(right, rightPin));
  console.log(JSON.stringify({ identities: result }));
  process.exitCode = result.includes("conflito") ? 1 : result.includes("inconclusivo") ? 2 : 0;
} catch {
  console.error("Comparação recusada. Confira participantes, arquivos e impressões.");
  process.exitCode = 1;
}
