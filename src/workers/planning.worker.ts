import { createSession, type Job } from "./session";
const compute = createSession();
let queue = Promise.resolve();
self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  const { id, job } = e.data;
  queue = queue.then(async () => {
    try {
      self.postMessage({ id, value: await compute(job) });
    } catch (error) {
      self.postMessage({
        id,
        error: error instanceof Error ? error.message : "Calculation failed.",
      });
    }
  });
};
