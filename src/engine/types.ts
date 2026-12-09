export const models = {
  seasonal_naive_7: "Seasonal naïve",
  holt_linear: "Holt linear",
  holt_winters_7: "Weekly Holt-Winters",
  croston_sba: "Croston SBA",
  dow_ridge: "Weekday ridge",
} as const;
export type Model = keyof typeof models;
export const scenarios = {
  baseline: "Baseline (current plan)",
  surge: "Demand surge (+25%)",
  delay: "Supplier delay (+4 days)",
  crunch: "Capital crunch (−30%)",
  compound: "Compound peak stress",
} as const;
export const levels = {
  "90": 1.2816,
  "95": 1.6449,
  "97.5": 1.96,
  "99": 2.3263,
  "99.9": 3.0902,
} as const;
export type Params = {
  date: string;
  horizon: number;
  model: Model | "auto";
  scenario: keyof typeof scenarios;
  service: keyof typeof levels;
};
export type Item = {
  sku: string;
  name: string;
  location: string;
  hand: number;
  onOrder: number;
  safety: number;
  lead: number;
  leadSD: number;
  cost: number;
  price: number;
  moq: number;
  receiptDate?: string;
  receiptQty?: number;
  asOf?: string;
};
export type Series = { first: number; values: number[] };
export type Funds = {
  id: string;
  period: string;
  cap: number;
  reserve: number;
  currency: string;
  policy: string;
};
export type Dataset = {
  items: Item[];
  series: Series[];
  funds: Funds;
  demandRows: number;
  dates: number;
  notes: string[];
};
export type Score = {
  id: Model;
  accuracy: number | null;
  wape: number | null;
  bias: number | null;
  rmse: number;
  days: number;
};
export type Point = {
  date: string;
  demand: number;
  receipt: number;
  po: number;
  end: number;
  safety: number;
  low: number;
  high: number;
};
export const defaultParams = (date: string): Params => ({
  date,
  horizon: 7,
  model: "auto",
  scenario: "baseline",
  service: "95",
});
