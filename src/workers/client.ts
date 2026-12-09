import { createSession, type Job, type Reply } from "./session";
const pending = new Map<
  number,
  { resolve: (v: Reply) => void; reject: (e: Error) => void }
>();
const local = createSession();
let worker: Worker | null = null,
  next = 0;
export function run(job: Job): Promise<Reply> {
  if (typeof Worker === "undefined") return local(job);
  if (!worker) {
    worker = new Worker(new URL("./planning.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (e) => {
      const handler = pending.get(e.data.id);
      if (!handler) return;
      pending.delete(e.data.id);
      if (e.data.error) handler.reject(Error(e.data.error));
      else handler.resolve(e.data.value);
    };
    worker.onerror = () => {
      for (const h of pending.values())
        h.reject(
          Error(
            "The planning worker stopped. Restore the demo or reload your reports.",
          ),
        );
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++next;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, job });
  });
}
