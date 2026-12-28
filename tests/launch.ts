import { spawn } from "node:child_process";
// Aguarda a primeira linha e falha na hora se o processo encerrar antes, por exemplo por porta em uso.
export async function launch(args: string[], env: Record<string, string>) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let errors = "";
  child.stderr.on("data", (x) => {
    errors += x;
  });
  await new Promise((resolve, reject) => {
    child.stdout.once("data", resolve);
    child.once("exit", (code) => reject(Error(`Processo encerrado (${code}): ${errors}`)));
  });
  return child;
}
