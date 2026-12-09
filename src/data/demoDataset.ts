import type { Dataset, Item } from "../engine/types";
import { dayNumber, isoDay } from "../utils/formatters";
// A fixed random stream keeps the same SKU/day reproducible for any given anchor.
function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + 1) / 4294967297;
  };
}
const specs = [
  ["Premium tea · 250 g", "Pune", 83, 310, 140, 110, 5, 1.1, 72, 112, 24],
  [
    "Filter coffee · 500 g",
    "Bengaluru",
    46,
    265,
    100,
    75,
    6,
    1.6,
    162,
    249,
    12,
  ],
  ["Oat drink · 1 L", "Mumbai", 61, 195, 90, 90, 4, 0.8, 84, 135, 18],
  ["Hand wash · 500 ml", "Pune", 28, 250, 60, 55, 8, 1.4, 61, 99, 24],
  ["Packing tape · 48 mm", "Nashik", 18, 105, 45, 35, 5, 0.7, 31, 48, 12],
  ["Pump seal · spare", "Nashik", 3, 8, 0, 6, 12, 3.5, 290, 525, 2],
] as const;
export function demoDataset(date: string): Dataset {
  const today = dayNumber(date),
    first = today - 365,
    rand = random(4711);
  const gaussian = () =>
    Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  const items: Item[] = specs.map(
    (
      [name, location, , hand, onOrder, safety, lead, leadSD, cost, price, moq],
      i,
    ) => ({
      sku: "SKU-0" + (i + 1),
      name,
      location,
      hand,
      onOrder,
      safety,
      lead,
      leadSD,
      cost,
      price,
      moq,
      asOf: date,
      receiptDate: isoDay(today + Math.max(1, lead - 2)),
      receiptQty: onOrder,
    }),
  );
  const series = specs.map((s, k) => ({
    first,
    values: Array.from({ length: 365 }, (_, i) => {
      const d = new Date((first + i) * 86400000),
        dow = d.getUTCDay(),
        base = s[2];
      if (k === 5)
        return rand() < 0.78 ? 0 : Math.max(1, Math.round(3 + rand() * 4));
      const weekly = [
        [0.6, 1.14, 1.12, 1.03, 1.06, 1.22, 0.77],
        [0.75, 0.88, 1, 1, 1.1, 1.25, 1.2],
      ][k % 2][dow];
      const peak =
        (d.getUTCDate() > 26 ? 1.13 : 1) *
        (d.getUTCMonth() === 9 && d.getUTCDate() > 18 ? 1.2 : 1);
      return Math.max(
        0,
        Math.round(
          base *
            (k === 3 ? 1 : weekly) *
            (1 + ((k === 1 ? 0.48 : 0.09) * i) / 365) *
            peak +
            gaussian() * base * (k === 2 ? 0.2 : 0.06),
        ),
      );
    }),
  }));
  return {
    items,
    series,
    funds: {
      id: "OPS-01",
      period: "Active purchasing window",
      cap: 61000,
      reserve: 15500,
      currency: "INR",
      policy: "margin_at_risk",
    },
    demandRows: 365,
    dates: 365,
    notes: [],
  };
}
