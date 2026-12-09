import { test } from "node:test";
import assert from "node:assert/strict";
import { demoDataset } from "../src/data/demoDataset";
import { calculate, prepare } from "../src/engine/planner";
import { forecast, tournament } from "../src/engine/models";
import { defaultParams, levels, type Model } from "../src/engine/types";
import {
  greeting,
  displayDate,
  pluralize,
  dayNumber,
} from "../src/utils/formatters";
import {
  rows,
  templates,
  parseReports,
  readReports,
  safeCell,
  csvCell,
} from "../src/security/csvGuard";
import {
  assertNoRawRows,
  buildSanitizedAISummary,
} from "../src/security/aiPrivacyGuard";
import { createSession } from "../src/workers/session";
import handler from "../netlify/functions/planner-brief.mts";
const date = "2026-12-09",
  d = demoDataset(date),
  p = defaultParams(date),
  files = templates(d),
  base = calculate(d, p);
test("365 calendar rows, six independent daily series, one financial guardrail", () => {
  assert.deepEqual(demoDataset(date), d);
  assert.equal(d.series.length, 6);
  assert(d.series.every((s) => s.values.length === 365));
  assert.equal(rows(files.hda).length, 366);
  assert.deepEqual(parseReports(files, date).series, d.series);
  assert.equal(base.current.rows.length, 6);
});
test("first plan populated, chart, funded and deferred actions", () => {
  const r = base.current;
  assert(
    r.hand > 0 &&
      r.safety > 0 &&
      r.recommended! > 0 &&
      r.total > 0 &&
      r.deferred > 0 &&
      r.approved > 0,
  );
  assert(r.rows.every((it) => it.points.length === 14));
  assert(r.rows.some((it) => it.stockout || it.breach));
});
test("14, 30, 90 and 365 days aggregate correct window and interval", () => {
  for (const h of [1, 7, 14, 30, 90, 365]) {
    const r = calculate(d, { ...p, horizon: h }).current;
    assert(r.lower! <= r.total && r.upper! >= r.total);
    assert.equal(r.days, h >= 30 ? 30 : 14);
    assert(
      Math.abs(
        r.total -
          r.rows
            .flatMap((it) => it.daily.slice(0, h))
            .reduce((a, b) => a + b, 0),
      ) < 1e-5,
    );
  }
});
test("prior-only prediction; all scores independently reproduced on final 28 days", () => {
  for (const [i, s] of d.series.entries()) {
    const fit = prepare(d, p)[i],
      observed = s.values.slice(-28),
      den = observed.reduce((a, b) => a + b, 0);
    for (const sc of fit.scores) {
      const pred = forecast(sc.id, s.values.slice(0, -28), 28, s.first),
        err = pred.map((x, j) => x - observed[j]);
      assert(
        Math.abs(sc.rmse - Math.sqrt(err.reduce((a, b) => a + b * b, 0) / 28)) <
          1e-8,
      );
      assert(
        Math.abs(sc.bias! - (100 * err.reduce((a, b) => a + b, 0)) / den) <
          1e-8,
      );
      assert(
        Math.abs(
          sc.wape! - (100 * err.reduce((a, b) => a + Math.abs(b), 0)) / den,
        ) < 1e-8,
      );
    }
    assert.equal(fit.selected.id, fit.scores[0].id);
  }
});
test("future sales cannot leak into fits", () => {
  const copy = structuredClone(d);
  for (const s of copy.series) s.values.push(1e8, 2e8);
  assert.deepEqual(prepare(copy, p), prepare(d, p));
});
test("intermittent eligibility and all-zero holdout scores", () => {
  const dense = Array(100).fill(20);
  assert(!tournament(dense, 0).some((x) => x.id === "croston_sba"));
  const score = tournament(Array(100).fill(0), 0);
  assert(score.some((x) => x.id === "croston_sba"));
  assert(score.every((x) => x.wape === null && x.rmse === 0));
});
test("seasonal repeats the final week, linear model stable on constant, SBA closed form", () => {
  assert.deepEqual(
    forecast("seasonal_naive_7", [1, 2, 3, 4, 5, 6, 7], 8, 0),
    [1, 2, 3, 4, 5, 6, 7, 1],
  );
  for (const id of ["holt_linear", "holt_winters_7", "dow_ridge"] as Model[])
    assert(
      forecast(id, Array(365).fill(42), 30, 0).every(
        (x) => Math.abs(x - 42) < 1,
      ),
    );
  assert.equal(forecast("croston_sba", [0, 5, 0, 5, 0, 5], 1, 0)[0], 2.25);
});
test("safety uses selected holdout RMSE and demand rate for every service quantile", () => {
  for (const service of Object.keys(levels) as (keyof typeof levels)[]) {
    const r = calculate(d, { ...p, service }).current;
    for (let i = 0; i < r.rows.length; i++) {
      const it = r.rows[i],
        mu = d.series[i].values.reduce((a, b) => a + b, 0) / 365;
      assert.equal(
        it.recommended,
        Math.ceil(
          levels[service] *
            Math.sqrt(it.lead * it.rmse ** 2 + mu ** 2 * it.item.leadSD ** 2),
        ),
      );
    }
  }
});
test("capital changes purchasing, preserves demand and allocates whole lots within net cap", () => {
  for (const cap of [0, 10, 20000, 61000, 1e8]) {
    const data = { ...d, funds: { ...d.funds, cap } };
    const c = calculate(data, p).current;
    assert.equal(c.total, base.current.total);
    assert(c.approved <= Math.max(0, cap - d.funds.reserve));
    for (const row of c.rows)
      assert(row.approved % row.item.moq === 0 && row.approved <= row.raw);
  }
});
test("surge ends after day 14, delay moves receipts, crunch applies before reserve, compound combines", () => {
  for (const scenario of ["surge", "delay", "crunch", "compound"] as const) {
    const a = calculate(d, { ...p, horizon: 30, scenario }),
      r = a.current.rows[0],
      b = a.baseline.rows[0];
    assert.equal(
      r.daily[0] / b.daily[0],
      scenario === "surge" ? 1.25 : scenario === "compound" ? 1.2 : 1,
    );
    assert.equal(r.daily[14], b.daily[14]);
    assert.equal(
      r.lead - b.lead,
      scenario === "delay" ? 4 : scenario === "compound" ? 3 : 0,
    );
    if (scenario === "crunch") assert.equal(a.current.budget, 27200);
  }
});
test("each inventory projection balances daily flows, including credited PO receipts", () => {
  for (const r of base.current.rows) {
    let end = r.item.hand;
    for (const q of r.points) {
      end += q.receipt - q.demand;
      assert.equal(end, q.end);
      assert(q.low <= end && q.high >= end);
    }
  }
});
test("apply, restore, incomplete/failed uploads leave valid session intact", async () => {
  const s = createSession();
  let z = await s({ op: "demo", params: p });
  const rec = z.plan.current.recommended;
  z = await s({ op: "apply", params: p });
  assert.equal(z.plan.current.safety, rec);
  assert(
    z.plan.current.rows.every((it) => it.points[0].safety === it.recommended),
  );
  await assert.rejects(s({ op: "upload", params: p }));
  z = await s({ op: "plan", params: p });
  assert.equal(z.plan.current.safety, rec);
  z = await s({ op: "demo", params: p });
  assert.equal(z.plan.current.safety, base.current.safety);
});
test("short history yields forecast but no fabricated interval or buffer", () => {
  const copy = structuredClone(d);
  copy.series.forEach((s) => {
    s.first += 355;
    s.values = s.values.slice(-10);
  });
  const r = calculate(copy, p).current;
  assert(r.total > 0);
  assert.equal(r.recommended, null);
  assert.equal(r.lower, null);
});
test("missing day, duplicate key, bad ISO date, wrong header and invalid money rejected", () => {
  const cs = files.hda.split("\r\n");
  for (const bad of [
    [cs[0], ...cs.slice(1, 4), ...cs.slice(5)].join("\r\n"),
    cs[0] + "\n" + cs[1] + "\n" + cs[1],
    files.hda.replace(/\d{4}-\d\d-\d\d/, "2026-02-31"),
  ])
    assert.throws(() => parseReports({ ...files, hda: bad }, date));
  assert.throws(() =>
    parseReports(
      { ...files, finance: files.finance.replace("max_po_budget", "budget") },
      date,
    ),
  );
  assert.throws(() =>
    parseReports(
      { ...files, finance: files.finance.replace('"61000"', '"6.0008"') },
      date,
    ),
  );
});
test("CSV quoting, BOM, diagnostics, UTF-8 and caps", async () => {
  assert.equal(rows('\uFEFFa,b\r\n"x,y","a""b"')[1].cells[1], 'a"b');
  assert.throws(() => rows('a,b\n"bad,x'));
  assert.throws(() => rows("a,b\nx"), /Row 2/);
  assert.throws(() => rows("a\n" + "1\n".repeat(100001)), /100,000/);
  const f = new File([new Uint8Array([255])], "a.csv");
  await assert.rejects(
    readReports({ hda: f, inventory: f, finance: f }),
    /UTF-8/,
  );
  for (const invalid of [
    new File(["a"], "bad.pdf"),
    new File([new Uint8Array(10 * 1024 * 1024 + 1)], "a.csv"),
  ])
    await assert.rejects(
      readReports({ hda: invalid, inventory: f, finance: f }),
      /10 MB/,
    );
});
test("formula-leading cells are neutralized on import and export", () => {
  for (const prefix of ["=", "+", "-", "@", "\t", "\r"]) {
    assert(safeCell(prefix + "text").startsWith("'"));
    assert(csvCell(prefix + "text").startsWith("\"'"));
  }
  const imported = parseReports(
    {
      ...files,
      inventory: files.inventory.replace("Premium tea · 250 g", "=text"),
    },
    date,
  );
  assert.equal(imported.items[0].name, "'=text");
});
test("AI uses numeric allowlist, blocks any extra keys, strings, nested rows", () => {
  const summary = buildSanitizedAISummary(base);
  assert.equal(Object.keys(summary).length, 9);
  assert.doesNotThrow(() => assertNoRawRows(summary));
  for (const s of [
    { ...summary, sku: "x" },
    { ...summary, inventoryUnits: [{ sku: "ABC" }] },
    { ...summary, forecastUnits: Infinity },
  ])
    assert.throws(() => assertNoRawRows(s));
});
test("AI function validates origin, content, schema and stream length without upstream calls", async () => {
  const url = "https://example.test/.netlify/functions/planner-brief",
    call = (body: unknown, origin = "https://example.test") =>
      handler(
        new Request(url, {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
  assert.equal((await handler(new Request(url))).status, 405);
  assert.equal((await call({}, "https://other.test")).status, 403);
  assert.equal((await call({ data: [1] })).status, 400);
  assert.equal((await call("a".repeat(4097))).status, 413);
});
test("localized dates, grammar and every greeting boundary", () => {
  assert.equal(displayDate(date), "09 Dec 2026");
  assert.equal(
    pluralize(1, "budget guardrail row", "budget guardrail rows"),
    "1 budget guardrail row",
  );
  for (const [h, k] of [
    [3, "evening"],
    [4, "morning"],
    [11, "morning"],
    [12, "afternoon"],
    [16, "afternoon"],
    [17, "evening"],
  ] as const)
    assert(greeting(h).includes(k));
});
