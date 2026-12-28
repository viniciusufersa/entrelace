import { exercise, series, conversationCsv } from "./conversation.ts";
declare const MLS_VERSIONS: Record<string, string>;
self.onmessage = async ({ data }) => {
  try {
    if (data.demo) {
      self.postMessage({ demo: await exercise() });
      return;
    }
    const result = await series(data.count, data.size, 3, (done, total) =>
      self.postMessage({ done, total }),
    );
    self.postMessage({
      csv: conversationCsv(result),
      result: {
        ...result,
        runtime: navigator.userAgent,
        cores: navigator.hardwareConcurrency,
        versions: MLS_VERSIONS,
      },
    });
  } catch {
    self.postMessage({ error: true });
  }
};
