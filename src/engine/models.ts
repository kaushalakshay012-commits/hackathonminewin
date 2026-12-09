import { models, type Model, type Score } from "./types";
const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
export const mean = (x: number[]) => (x.length ? sum(x) / x.length : 0);
const positive = (v: number) => Math.max(0, v);
function holt(y: number[], n: number) {
  let best = Infinity,
    level = 0,
    trend = 0;
  for (const alpha of [0.15, 0.3, 0.5])
    for (const beta of [0.05, 0.15, 0.3]) {
      let l = y[0],
        b = 0,
        sse = 0;
      for (let i = 1; i < y.length; i++) {
        const old = l,
          expected = l + b;
        sse += (y[i] - expected) ** 2;
        l = alpha * y[i] + (1 - alpha) * expected;
        b = beta * (l - old) + (1 - beta) * b;
      }
      if (sse < best) {
        best = sse;
        level = l;
        trend = b;
      }
    }
  return Array.from({ length: n }, (_, i) => positive(level + (i + 1) * trend));
}
function winters(y: number[], n: number) {
  if (y.length < 14) return holt(y, n);
  let level = mean(y.slice(0, 7)),
    trend = 0;
  const season = y.slice(0, 7).map((x) => x - level);
  for (let t = 7; t < y.length; t++) {
    const j = t % 7,
      prior = level + trend,
      old = level;
    level = 0.3 * (y[t] - season[j]) + 0.7 * prior;
    trend = 0.05 * (level - old) + 0.95 * trend;
    season[j] = 0.2 * (y[t] - prior) + 0.8 * season[j];
  }
  return Array.from({ length: n }, (_, i) =>
    positive(level + (i + 1) * trend + season[(y.length + i) % 7]),
  );
}
function croston(y: number[]) {
  let size = 0,
    interval = 0,
    last = -1;
  for (let i = 0; i < y.length; i++)
    if (y[i] > 0) {
      if (last < 0) {
        size = y[i];
        interval = i + 1;
      } else {
        size = 0.2 * y[i] + 0.8 * size;
        interval = 0.2 * (i - last) + 0.8 * interval;
      }
      last = i;
    }
  return interval > 0 ? (0.9 * size) / interval : 0;
}
// Solve the positive-definite ridge normal equations by pivoted elimination.
function solve(a: Float64Array[], b: Float64Array) {
  const d = b.length;
  for (let k = 0; k < d; k++) {
    let pivot = k;
    for (let i = k + 1; i < d; i++)
      if (Math.abs(a[i][k]) > Math.abs(a[pivot][k])) pivot = i;
    [a[k], a[pivot]] = [a[pivot], a[k]];
    [b[k], b[pivot]] = [b[pivot], b[k]];
    for (let i = k + 1; i < d; i++) {
      const ratio = a[i][k] / a[k][k];
      for (let j = k + 1; j < d; j++) a[i][j] -= ratio * a[k][j];
      b[i] -= ratio * b[k];
    }
  }
  for (let i = d - 1; i >= 0; i--) {
    for (let j = i + 1; j < d; j++) b[i] -= a[i][j] * b[j];
    b[i] /= a[i][i];
  }
  return b;
}
function ridge(y: number[], n: number, first: number) {
  if (y.length < 9) return Array(n).fill(mean(y)) as number[];
  const dim = 9,
    length = y.length,
    scale = Math.max(1, mean(y)),
    a = Array.from({ length: dim }, () => new Float64Array(dim)),
    b = new Float64Array(dim);
  for (let i = 0; i < dim; i++) a[i][i] = 0.2;
  let week = sum(y.slice(0, 7));
  for (let i = 7; i < length; i++) {
    const dow = (((first + i + 4) % 7) + 7) % 7,
      keys = [dow, 7, 8],
      values = [1, i / (length - 1), week / (7 * scale)];
    for (let u = 0; u < 3; u++) {
      const k = keys[u];
      b[k] += values[u] * y[i];
      for (let v = 0; v < 3; v++) a[k][keys[v]] += values[u] * values[v];
    }
    week += y[i] - y[i - 7];
  }
  const c = solve(a, b),
    last = y.slice(-7),
    out: number[] = [];
  for (let j = 0; j < n; j++) {
    const d = (((first + length + j + 4) % 7) + 7) % 7;
    const value = positive(
      c[d] + (c[7] * (length + j)) / (length - 1) + (c[8] * week) / (7 * scale),
    );
    out.push(value);
    week += value - last[j % 7];
    last[j % 7] = value;
  }
  return out;
}
export function forecast(
  id: Model,
  y: number[],
  steps: number,
  first: number,
): number[] {
  if (!y.length)
    throw Error("Add demand observations before the planning date.");
  switch (id) {
    case "holt_linear":
      return holt(y, steps);
    case "holt_winters_7":
      return winters(y, steps);
    case "croston_sba":
      return Array(steps).fill(croston(y));
    case "dow_ridge":
      return ridge(y, steps, first);
    default: {
      const last = y.slice(-7);
      return Array.from({ length: steps }, (_, i) => last[i % last.length]);
    }
  }
}
export function tournament(
  y: number[],
  first: number,
  manual?: Model,
): Score[] {
  const days = y.length >= 42 ? 28 : 0,
    train = days ? y.slice(0, -days) : y,
    actual = days ? y.slice(-days) : [];
  const candidates = Object.keys(models) as Model[],
    den = sum(actual);
  return candidates
    .filter(
      (id) =>
        id !== "croston_sba" ||
        manual === "croston_sba" ||
        train.filter((x) => x === 0).length / train.length >= 0.25,
    )
    .map((id) => {
      const predicted = days ? forecast(id, train, days, first) : [];
      let abs = 0,
        squared = 0,
        signed = 0;
      for (let i = 0; i < days; i++) {
        const error = predicted[i] - actual[i];
        abs += Math.abs(error);
        squared += error * error;
        signed += error;
      }
      const wape = den ? (100 * abs) / den : null;
      return {
        id,
        wape,
        bias: den ? (100 * signed) / den : null,
        accuracy: wape === null ? null : Math.max(0, 100 - wape),
        rmse: days ? Math.sqrt(squared / days) : 0,
        days,
      };
    })
    .sort((a, b) => (a.wape ?? a.rmse) - (b.wape ?? b.rmse) || a.rmse - b.rmse);
}
