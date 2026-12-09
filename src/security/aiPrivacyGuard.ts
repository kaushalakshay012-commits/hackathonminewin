import type { Plan } from "../engine/planner";
export function buildSanitizedAISummary(p: Plan) {
  const r = p.current;
  const summary = {
    horizonDays: p.params.horizon,
    skuCount: r.rows.length,
    forecastUnits: Math.round(r.total),
    inventoryUnits: r.hand,
    safetyUnits: r.safety,
    approvedSpend: r.approved,
    netBudget: r.budget,
    deferredUnits: r.deferred,
    breachingGroups: r.rows.filter((x) => x.breach).length,
  };
  assertNoRawRows(summary);
  return summary;
}
export const allowedKeys = [
  "horizonDays",
  "skuCount",
  "forecastUnits",
  "inventoryUnits",
  "safetyUnits",
  "approvedSpend",
  "netBudget",
  "deferredUnits",
  "breachingGroups",
] as const;
export function assertNoRawRows(
  x: unknown,
): asserts x is Record<(typeof allowedKeys)[number], number> {
  if (
    !x ||
    typeof x !== "object" ||
    Array.isArray(x) ||
    Object.keys(x).length !== allowedKeys.length ||
    !allowedKeys.every(
      (k) =>
        Object.hasOwn(x, k) &&
        typeof (x as any)[k] === "number" &&
        Number.isFinite((x as any)[k]) &&
        (x as any)[k] >= 0,
    )
  )
    throw Error(
      "Privacy check blocked the request. Only the nine approved numeric aggregates may leave this browser.",
    );
}
