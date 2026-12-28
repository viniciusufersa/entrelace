import { run } from "./experiment.ts";
import { demonstration } from "./synthetic.ts";
self.onmessage = async ({ data: params }) => {
  try {
    if (params.demo) {
      self.postMessage({ demo: await demonstration() });
      return;
    }
    const data = await run(params.count, params.warmup, params.size, (done, total) =>
      self.postMessage({ done, total }),
    );
    self.postMessage({
      data: {
        ...data,
        runtime: navigator.userAgent,
        cores: navigator.hardwareConcurrency,
        versions: LAB_VERSIONS,
      },
    });
  } catch {
    self.postMessage({ error: true });
  }
};
declare const LAB_VERSIONS: Record<string, string>;
