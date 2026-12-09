import { dayNumber, isoDay, validDate } from "../utils/formatters";
import { forecast, mean, tournament } from "./models";
import { levels, type Dataset, type Params, type Point } from "./types";

const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
const cents = (v: number) => Math.round(v * 100);
function shape(d: Dataset, p: Params) {
  if (
    !validDate(p.date) ||
    !d.items.length ||
    d.series.length !== d.items.length
  )
    throw Error("Choose a valid MRP date and three matching reports.");
  if (
    ![d.funds.cap, d.funds.reserve].every((x) => Number.isFinite(x) && x >= 0)
  )
    throw Error("Financial limits must be finite and nonnegative.");
  const unique = new Set<string>();
  d.items.forEach((it, i) => {
    const key = JSON.stringify([it.sku, it.location]);
    if (unique.has(key) || !it.sku || !it.location)
      throw Error("Every inventory row needs a unique SKU and location.");
    unique.add(key);
    const numeric = [
      it.hand,
      it.safety,
      it.onOrder,
      it.lead,
      it.leadSD,
      it.cost,
      it.price,
    ];
    if (
      !numeric.every((x) => Number.isFinite(x) && x >= 0) ||
      !Number.isInteger(it.moq) ||
      it.moq < 1 ||
      it.cost <= 0
    )
      throw Error(
        "Check inventory quantities and procurement inputs for " + it.sku + ".",
      );
    if (!d.series[i].values.every((x) => Number.isFinite(x) && x >= 0))
      throw Error("Demand must be finite and nonnegative for " + it.sku + ".");
    if (it.asOf && it.asOf !== p.date)
      throw Error(
        "Set the MRP date to the inventory snapshot (" +
          it.asOf +
          ") or upload a new snapshot.",
      );
    if (
      it.receiptDate &&
      it.receiptDate < p.date &&
      (it.receiptQty ?? it.onOrder) > 0
    )
      throw Error(
        "Confirm the overdue receipt for " + it.sku + " before planning.",
      );
    const s = d.series[i];
    if (s.first >= dayNumber(p.date))
      throw Error("Historical demand must begin before the MRP date.");
    if (s.first + s.values.length < dayNumber(p.date))
      throw Error(
        "Demand history for " +
          it.sku +
          " must include the day before the MRP date.",
      );
  });
}
export function prepare(d: Dataset, p: Params) {
  shape(d, p);
  const start = dayNumber(p.date);
  return d.items.map((_, i) => {
    const s = d.series[i],
      cut = start - s.first,
      first = s.first + Math.max(0, cut - 365),
      history = s.values.slice(Math.max(0, cut - 365), cut);
    const scores = tournament(
        history,
        first,
        p.model === "auto" ? undefined : p.model,
      ),
      selected =
        p.model === "auto" ? scores[0] : scores.find((x) => x.id === p.model);
    if (!selected) throw Error("Choose a forecast model from the list.");
    return {
      scores,
      selected,
      meanDaily: mean(history),
      lastWeek: mean(history.slice(-7)),
      estimate: forecast(
        selected.id,
        history,
        Math.max(365, Math.ceil(d.items[i].lead) + 12),
        first,
      ),
    };
  });
}
type Fits = ReturnType<typeof prepare>;
function evaluate(
  d: Dataset,
  p: Params,
  fits: Fits,
  buffers: number[],
  scenario: Params["scenario"],
) {
  const days = p.horizon >= 30 ? 30 : 14,
    start = dayNumber(p.date),
    f = d.funds;
  const budget = Math.max(
    0,
    Math.floor(cents(f.cap) * (scenario === "crunch" ? 0.7 : 1)) -
      cents(f.reserve),
  );
  const surplus =
    scenario === "surge" ? 0.25 : scenario === "compound" ? 0.2 : 0;
  const delay = scenario === "delay" ? 4 : scenario === "compound" ? 3 : 0;
  const rows = d.items.map((it, i) => {
    const fit = fits[i],
      lead = it.lead + delay,
      ss = buffers[i] ?? it.safety,
      rmse = fit.selected.rmse;
    const demand = (n: number) => fit.estimate[n] * (n < 14 ? 1 + surplus : 1);
    const daily = Array.from(
      { length: Math.max(p.horizon, days, lead + 7) },
      (_, k) => demand(k),
    );
    const rec = fit.selected.days
      ? Math.ceil(
          levels[p.service] *
            Math.sqrt(
              lead * rmse ** 2 +
                (fit.meanDaily * (1 + surplus)) ** 2 * it.leadSD ** 2,
            ),
        )
      : null;
    // Undated order quantity uses the stated mean lead time. Partial dated POs count only confirmed units.
    const receiptDay = it.receiptDate
        ? dayNumber(it.receiptDate) - start + delay
        : lead,
      open = it.receiptQty ?? it.onOrder;
    const protection = lead + 7,
      firm = receiptDay < protection ? open : 0;
    const need = Math.max(
      0,
      sum(daily.slice(0, protection)) + ss - it.hand - firm,
    );
    const raw = Math.ceil(need / it.moq) * it.moq,
      netMargin = Math.max(0, it.price - it.cost);
    const exposed = Math.max(
      0,
      sum(daily.slice(0, protection)) - it.hand - firm,
    );
    const priority = raw
      ? (netMargin * Math.min(exposed, raw)) / (raw * it.cost)
      : 0;
    return {
      sku: it.sku,
      name: it.name,
      location: it.location,
      key: JSON.stringify([it.sku, it.location]),
      item: it,
      current: ss,
      recommended: rec,
      lead,
      receiptDay,
      open,
      daily,
      rmse,
      raw,
      priority,
      approved: 0,
      expedite: 0,
      points: [] as Point[],
      breach: null as string | null,
      stockout: null as string | null,
      score: fit.selected,
      leaderboard: fit.scores,
    };
  });
  const ranking = [...rows].sort(
    (a, b) =>
      b.priority - a.priority ||
      b.daily[0] - a.daily[0] ||
      a.key.localeCompare(b.key, "en"),
  );
  let balance = budget,
    unconstrained = 0;
  for (const row of ranking) {
    const lot = cents(row.item.cost) * row.item.moq;
    row.approved = Math.min(row.raw, Math.floor(balance / lot) * row.item.moq);
    balance -= row.approved * cents(row.item.cost);
    unconstrained += row.raw * cents(row.item.cost);
  }
  for (const r of rows) {
    let end = r.item.hand;
    for (let i = 0; i < days; i++) {
      const po = i === r.lead ? r.approved : 0,
        receipt = (i === r.receiptDay ? r.open : 0) + po;
      end += receipt - r.daily[i];
      const date = isoDay(start + i),
        band = 1.96 * r.rmse * Math.sqrt(i + 1);
      r.points.push({
        date,
        demand: r.daily[i],
        receipt,
        po,
        end,
        safety: r.current,
        low: end - band,
        high: end + band,
      });
      if (i < r.lead) r.expedite = Math.max(r.expedite, Math.ceil(-end));
      if (!r.breach && end < r.current) r.breach = date;
      if (!r.stockout && end <= 0) r.stockout = date;
    }
  }
  const total = rows.reduce((s, r) => s + sum(r.daily.slice(0, p.horizon)), 0),
    variance = rows.reduce((s, r) => s + r.rmse ** 2, 0);
  const width = 1.96 * Math.sqrt(variance * p.horizon),
    validStats = rows.every((r) => r.score.days === 28);
  return {
    rows,
    ranking: ranking.map((r) => r.key),
    total,
    lower: validStats ? Math.max(0, total - width) : null,
    upper: validStats ? total + width : null,
    days,
    hand: sum(rows.map((r) => r.item.hand)),
    safety: sum(rows.map((r) => r.current)),
    recommended: validStats ? sum(rows.map((r) => r.recommended!)) : null,
    approved: (budget - balance) / 100,
    unconstrained: unconstrained / 100,
    budget: budget / 100,
    deferred: sum(rows.map((r) => r.raw - r.approved)),
  };
}
export function calculate(
  d: Dataset,
  p: Params,
  buffers: number[] = [],
  fits = prepare(d, p),
) {
  const baseline = evaluate(d, p, fits, buffers, "baseline"),
    current =
      p.scenario === "baseline"
        ? baseline
        : evaluate(d, p, fits, buffers, p.scenario);
  const lastWeek = sum(fits.map((x) => x.lastWeek)),
    avg = current.total / p.horizon;
  return {
    current,
    baseline,
    params: p,
    trend: lastWeek ? (avg / lastWeek - 1) * 100 : null,
    dateCount: d.dates,
    rowCount: d.demandRows,
    observations: d.series.reduce((s, x) => s + x.values.length, 0),
    currency: d.funds.currency,
    funds: d.funds,
    notes: d.notes,
    demandDates: [
      isoDay(Math.min(...d.series.map((s) => s.first))),
      isoDay(Math.max(...d.series.map((s) => s.first + s.values.length - 1))),
    ],
  };
}
export type Plan = ReturnType<typeof calculate>;
export type ResultRow = Plan["current"]["rows"][number];
