import { demoDataset } from "../data/demoDataset";
import { calculate, prepare } from "../engine/planner";
import type { Dataset, Params } from "../engine/types";
import { parseReports, readReports, type Uploads } from "../security/csvGuard";
export type Job = {
  op: "recalculate" | "demo" | "plan" | "upload" | "apply";
  params: Params;
  files?: Uploads;
};
export function createSession() {
  let data: Dataset | undefined,
    mode: "demo" | "custom" = "demo",
    buffers: number[] = [],
    signature = "",
    fits: ReturnType<typeof prepare> | undefined;
  return async (job: Job) => {
    const before = performance.now(),
      p = job.params;
    let next = data,
      nextMode = mode,
      nextBuffers = buffers;
    if (job.op === "upload") {
      next = parseReports(await readReports(job.files!), p.date);
      nextMode = "custom";
      nextBuffers = [];
    } else if (
      job.op === "demo" ||
      !data ||
      (mode === "demo" && data.items[0].asOf !== p.date)
    ) {
      next = demoDataset(p.date);
      nextMode = "demo";
      nextBuffers = [];
    }
    if (!next) throw Error("Load a dataset first.");
    const key = p.date + "/" + p.model;
    const trained =
      job.op !== "recalculate" && next === data && fits && signature === key
        ? fits
        : prepare(next, p);
    let plan = calculate(next, p, nextBuffers, trained);
    if (job.op === "apply") {
      if (plan.current.recommended === null)
        throw Error(
          "Add enough history for a 28-day holdout before applying a buffer.",
        );
      nextBuffers = plan.current.rows.map((r) => r.recommended!);
      plan = calculate(next, p, nextBuffers, trained);
    }
    data = next;
    mode = nextMode;
    buffers = nextBuffers;
    signature = key;
    fits = trained;
    return { plan, mode, ms: performance.now() - before };
  };
}
export type Reply = Awaited<ReturnType<ReturnType<typeof createSession>>>;
