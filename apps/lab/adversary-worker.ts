import { adversary } from "./adversary.ts";

self.onmessage = async ({ data }: MessageEvent<unknown>) => {
  if (typeof data !== "boolean") {
    self.postMessage({ error: true });
    return;
  }
  try {
    self.postMessage({ result: await adversary(data) });
  } catch {
    self.postMessage({ error: true });
  }
};
