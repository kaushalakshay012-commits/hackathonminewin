import { useRef, useState, useEffect } from "react";
import { demoDataset } from "./data/demoDataset";
import Header, { useLocalGreeting } from "./components/Header";
import InventoryChart from "./components/InventoryChart";
import { Brief } from "./components/Brief";
import {
  levels,
  models,
  scenarios,
  defaultParams,
  type Params,
} from "./engine/types";
import {
  displayDate,
  localDate,
  units,
  money,
  pluralize,
} from "./utils/formatters";
import {
  csvCell,
  templates,
  type Kind,
  type Uploads,
} from "./security/csvGuard";
import { run } from "./workers/client";
import type { Reply, Job } from "./workers/session";
const names: Record<Kind, string> = {
  hda: "HDA demand history",
  inventory: "Inventory snapshots",
  finance: "Financial guardrail",
};
const horizons: Record<number, string> = {
  1: "Today",
  7: "Next 7 days",
  14: "Next 14 days",
  30: "Next 30 days",
  90: "Next 90 days",
  365: "Next 365 days",
};
function sign(n: number) {
  return (n > 0 ? "+" : "") + units(n);
}
function download(text: string, name: string) {
  const url = URL.createObjectURL(
    new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export default function App({
  initial,
  staticPreview = false,
}: {
  initial: Reply;
  staticPreview?: boolean;
}) {
  useEffect(() => {
    document.documentElement.dataset.plannerReady = "yes";
  }, []);
  const [result, setResult] = useState(initial),
    [params, setParams] = useState(initial.plan.params),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [files, setFiles] = useState<Partial<Uploads>>({}),
    [resetKey, setResetKey] = useState(0),
    [rank, setRank] = useState(""),
    [version, setVersion] = useState(0);
  const latest = useRef(0),
    clock = useLocalGreeting(),
    p = result.plan,
    r = p.current,
    price = (n: number) => money(n, p.currency);
  async function update(op: Job["op"], next = params) {
    const id = ++latest.current;
    setBusy(true);
    setNotice("");
    setParams(next);
    try {
      const output = await run({
        op,
        params: next,
        files: op === "upload" ? (files as Uploads) : undefined,
      });
      if (id !== latest.current) return;
      setResult(output);
      setVersion((v) => v + 1);
      if (op === "demo" || op === "upload") {
        setFiles({});
        setRank("");
        setResetKey((k) => k + 1);
      }
      if (op === "apply") setNotice("Updated the active plan’s safety stock.");
      if (op === "upload")
        setNotice("All three reports passed validation. Your plan is ready.");
    } catch (e) {
      if (id === latest.current) {
        setParams(result.plan.params);
        setNotice(
          (e instanceof Error ? e.message : String(e)) +
            " Showing the last valid plan.",
        );
      }
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }
  function change<K extends keyof Params>(k: K, v: Params[K]) {
    void update("plan", { ...params, [k]: v });
  }
  const selected = r.rows.find((row) => row.key === rank) ?? r.rows[0],
    delta = r.recommended === null ? null : r.recommended - r.safety;
  const rowByKey = new Map(r.rows.map((row) => [row.key, row]));
  const ranked = r.ranking.map((key) => rowByKey.get(key)!);
  const approveCount = r.rows.filter((row) => row.approved > 0).length,
    earliest = r.rows
      .map((row) => row.breach)
      .filter((s): s is string => !!s)
      .sort()[0];
  function exportOrders() {
    download(
      [
        [
          "MRP date",
          "SKU",
          "Location",
          "Model",
          "Suggested buffer",
          "Current buffer",
          "Raw quantity",
          "Approved units",
          "Deferred units",
          "Approved spend",
          "Currency",
          "Margin at risk per invested unit of currency",
        ],
        ...ranked.map((row) => [
          displayDate(p.params.date),
          row.sku,
          row.location,
          models[row.score.id],
          row.recommended ?? "Insufficient history",
          row.current,
          row.raw,
          row.approved,
          row.raw - row.approved,
          Number((row.approved * row.item.cost).toFixed(2)),
          p.currency,
          Number(row.priority.toFixed(4)),
        ]),
      ]
        .map((line) => line.map(csvCell).join(","))
        .join("\r\n"),
      "MyDpYojana-plan-" + p.params.date + ".csv",
    );
  }
  function refresh() {
    const count = Object.keys(files).length;
    if (count && count !== 3) {
      setNotice("Choose all three CSV reports to replace the active dataset.");
      return;
    }
    void update(count ? "upload" : "recalculate");
  }
  return (
    <>
      <Header mode={result.mode} />
      <main>
        <section className="intro">
          <div>
            <div className="briefline">
              <span className="workspace sm:hidden">
                {result.mode} workspace
              </span>
              <span>
                {staticPreview ? displayDate(p.params.date) : clock.line} ·
                Daily demand brief
              </span>
            </div>
            <h1>{staticPreview ? "Your daily demand plan." : clock.title}</h1>
            <p>
              Your demand, stock buffers and purchasing decisions in one plan.
            </p>
          </div>
          <a className="upload-link" href="#reports">
            ↑ &nbsp; Upload reports
          </a>
        </section>
        <section className="control-panel" aria-label="Plan parameters">
          <label>
            Planning date (MRP)
            <span className="date-control">
              {displayDate(params.date)}
              <input
                aria-label="Planning date (MRP)"
                type="date"
                value={params.date}
                onChange={(e) => {
                  if (e.target.value) change("date", e.target.value);
                }}
              />
            </span>
          </label>
          <label>
            Forecast horizon
            <select
              aria-label="Forecast horizon"
              value={params.horizon}
              onChange={(e) => change("horizon", +e.target.value)}
            >
              {Object.entries(horizons).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Forecast model
            <select
              aria-label="Forecast model"
              value={params.model}
              onChange={(e) =>
                change("model", e.target.value as Params["model"])
              }
            >
              <option value="auto">Auto-select</option>
              {Object.entries(models).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            What-if scenario
            <select
              aria-label="What-if scenario"
              value={params.scenario}
              onChange={(e) =>
                change("scenario", e.target.value as Params["scenario"])
              }
            >
              {Object.entries(scenarios).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            Target service level
            <select
              aria-label="Target service level"
              value={params.service}
              onChange={(e) =>
                change("service", e.target.value as Params["service"])
              }
            >
              {Object.keys(levels)
                .sort((a, b) => +a - +b)
                .map((k) => (
                  <option value={k} key={k}>
                    {k}%
                  </option>
                ))}
            </select>
          </label>
        </section>
        <div className="status-line" role="status">
          {busy
            ? "Recalculating the plan…"
            : notice ||
              "Plan for " +
                displayDate(p.params.date) +
                " · " +
                (result.mode === "demo"
                  ? "Synthetic demo data"
                  : "Validated CSV data")}
        </div>
        <div className="kpis">
          <article className="kpi dark">
            <div className="eyebrow">Forecast demand</div>
            <strong data-testid="demand">{units(r.total)}</strong>
            <small>
              {horizons[p.params.horizon]} · {units(r.total / p.params.horizon)}{" "}
              units/day
            </small>
            <span className="trend">
              {p.trend === null
                ? "No prior demand"
                : (p.trend >= 0 ? "↗ +" : "↘ ") +
                  p.trend.toFixed(1) +
                  "% vs prior 7-day rate"}
            </span>
          </article>
          <article className="kpi">
            <div className="eyebrow">Available inventory</div>
            <strong>{units(r.hand)}</strong>
            <small>Units on hand</small>
            <span>
              {pluralize(r.rows.length, "SKU/location", "SKU/locations")}
            </span>
          </article>
          <article className="kpi">
            <div className="eyebrow">Current safety stock</div>
            <strong data-testid="current">{units(r.safety)}</strong>
            <small>Units in the active buffer</small>
            <span>
              {earliest
                ? "First breach " + displayDate(earliest)
                : "Buffer covered"}
            </span>
          </article>
          <article className="kpi buffer">
            <div className="eyebrow">Recommended safety stock</div>
            <strong data-testid="recommended">
              {r.recommended === null
                ? "More history needed"
                : units(r.recommended)}
            </strong>
            <small>
              {delta === null
                ? "At least 42 daily observations"
                : sign(delta) +
                  " units" +
                  (r.safety
                    ? " · " +
                      (delta >= 0 ? "+" : "") +
                      ((100 * delta) / r.safety).toFixed(1) +
                      "%"
                    : " · new buffer")}
            </small>
            <button
              disabled={
                busy ||
                delta === null ||
                r.rows.every((v) => v.recommended === v.current)
              }
              onClick={() => update("apply")}
            >
              Apply buffer
            </button>
          </article>
        </div>
        <div className="overview-grid">
          <InventoryChart plan={p} />
          <section className="card funding">
            <div className="eyebrow">Purchasing capacity</div>
            <h2>Working-capital guardrail</h2>
            <p>
              {p.funds.period} · {p.currency}
            </p>
            <strong className="big-money">{price(r.approved)}</strong>
            <span>Approved PO spend</span>
            <div
              className="budgetbar"
              role="meter"
              aria-label="Approved spend as share of net budget"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={
                r.budget ? Math.round((100 * r.approved) / r.budget) : 0
              }
            >
              <i
                style={{
                  width:
                    (r.budget
                      ? Math.min(100, (100 * r.approved) / r.budget)
                      : 0) + "%",
                }}
              />
            </div>
            <dl>
              {[
                ["Unconstrained need", price(r.unconstrained)],
                ["Net budget cap", price(r.budget)],
                ["Working-capital reserve", price(p.funds.reserve)],
                ["Deferred units", units(r.deferred)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <small>Capital limits purchases. Demand comes from history.</small>
          </section>
        </div>
        <section className="card decisions">
          <div className="section-title">
            <div>
              <div className="eyebrow">Recommended actions</div>
              <h2>Daily decision list</h2>
            </div>
            <button className="secondary" onClick={exportOrders}>
              Export plan CSV
            </button>
          </div>
          <p>
            {pluralize(approveCount, "SKU has", "SKUs have")} a funded purchase
            recommendation. Orders assume a seven-day review cycle.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Priority / item",
                    "Planning action",
                    "Buffer action",
                    "Approved spend",
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ranked.map((row, i) => (
                  <tr key={row.key}>
                    <td>
                      <b>
                        {i + 1}. {row.name}
                      </b>
                      <small>
                        {row.sku} · {row.location}
                      </small>
                    </td>
                    <td>
                      <b>
                        {row.approved
                          ? "Order " + units(row.approved) + " units"
                          : row.raw
                            ? "Defer " + units(row.raw) + " units"
                            : "Hold current position"}
                      </b>
                      <small>
                        {row.raw > row.approved && row.approved > 0
                          ? units(row.raw - row.approved) + " units deferred · "
                          : ""}
                        {row.breach
                          ? "Buffer breach " + displayDate(row.breach)
                          : "Buffer covered"}
                      </small>
                    </td>
                    <td>
                      {row.expedite > 0 && (
                        <small>
                          Expedite or transfer {units(row.expedite)} units
                          before the new PO arrives.
                        </small>
                      )}
                      {row.recommended === null
                        ? "Add demand history"
                        : row.current === row.recommended
                          ? "Maintain " + units(row.current)
                          : "Adjust " +
                            units(row.current) +
                            " → " +
                            units(row.recommended)}
                    </td>
                    <td>{price(row.approved * row.item.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <div className="bottom-grid">
          <section className="card">
            <div className="eyebrow">Forecast evidence</div>
            <h2>Model selection</h2>
            <p>
              {params.model === "auto"
                ? "Auto-select ranks models for each SKU/location."
                : models[params.model] + " selected."}{" "}
              Forecast range for {p.params.horizon}{" "}
              {p.params.horizon === 1 ? "day" : "days"} at 95%:{" "}
              <b>
                {r.lower === null
                  ? "More history needed"
                  : units(r.lower) + " to " + units(r.upper!) + " units"}
              </b>
              .
            </p>
            <details>
              <summary>View holdout leaderboard</summary>
              <label>
                SKU/location
                <select
                  aria-label="SKU/location"
                  value={selected.key}
                  onChange={(e) => setRank(e.target.value)}
                >
                  {r.rows.map((row) => (
                    <option value={row.key} key={row.key}>
                      {row.sku} · {row.location}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                <b>Selected · {models[selected.score.id]}</b>
                <br />
                {selected.score.days
                  ? "28-day fixed-origin holdout · ranked by WAPE"
                  : "Fewer than 42 observations · seasonal baseline until scoring is available"}
              </p>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {["Model", "WAPE", "Accuracy", "Bias", "RMSE"].map(
                        (t) => (
                          <th key={t}>{t}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.leaderboard.map((s) => (
                      <tr key={s.id}>
                        <td>{models[s.id]}</td>
                        {[s.wape, s.accuracy, s.bias].map((x, i) => (
                          <td key={i}>
                            {x === null ? "Unscored" : x.toFixed(1) + "%"}
                          </td>
                        ))}
                        <td>{s.days ? s.rmse.toFixed(2) : "Unscored"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
          <Brief key={version} plan={p} />
        </div>
        <section id="reports" className="card">
          <div className="section-title">
            <div>
              <div className="eyebrow">Planning inputs</div>
              <h2>Upload your reports</h2>
            </div>
            <span className="badge">CSV only</span>
          </div>
          <p>
            Download the templates, replace the sample values and choose all
            three files. Use ISO dates in source data. Each file stays on this
            device.
          </p>
          <div className="uploads" key={resetKey}>
            {(Object.keys(names) as Kind[]).map((k, i) => (
              <div key={k}>
                <strong>{names[k]}</strong>
                <small>
                  {
                    [
                      pluralize(
                        p.rowCount,
                        "daily observation",
                        "daily observations",
                      ),
                      pluralize(
                        r.rows.length,
                        "SKU/location snapshot",
                        "SKU/location snapshots",
                      ),
                      "1 budget guardrail row",
                    ][i]
                  }
                </small>
                <a
                  href={"/templates/" + k + ".csv"}
                  download
                  onClick={(e) => {
                    e.preventDefault();
                    download(
                      templates(demoDataset(params.date))[k],
                      k + ".csv",
                    );
                  }}
                >
                  Download template ↓
                </a>
                <label className="upload-field">
                  {files[k]?.name || "Choose CSV"}
                  <input
                    aria-label={names[k] + " CSV"}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setFiles((old) => {
                        const next = { ...old };
                        if (f) next[k] = f;
                        else delete next[k];
                        return next;
                      });
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
          <div className="buttons">
            <button className="primary" disabled={busy} onClick={refresh}>
              Validate files &amp; refresh forecast
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => update("demo", defaultParams(localDate()))}
            >
              Restore demo data
            </button>
          </div>
          {p.notes.map((n) => (
            <small key={n}>{n}</small>
          ))}
          <details>
            <summary>Planning assumptions</summary>
            <p>
              History covers {displayDate(p.demandDates[0])} to{" "}
              {displayDate(p.demandDates[1])}. A holdout needs 42 consecutive
              days. Each run uses up to 365 days before the MRP date. The demo
              moves with the selected MRP date.
            </p>
            <p>
              New POs arrive at lead time. Undated open orders are assumed to
              arrive at mean lead time. Only the specified receipt quantity is
              used for a partially dated PO. Negative projected inventory
              represents a backlog. Intervals assume independent daily and SKU
              errors. MOQ lots are ranked by exposed gross margin per unit of
              capital.
            </p>
            <p>
              Surge increases the first 14 days by 25%. Delay shifts receipts
              and lead time four days. Crunch cuts the gross purchasing cap by
              30% before the reserve. Compound combines a 20% uplift for 14 days
              with a three-day delay.
            </p>
          </details>
        </section>
      </main>
      <footer>
        <strong>MyDpYojana.com</strong>
        <span>
          Engine:{" "}
          <b data-testid="speed">
            {staticPreview ? "ready" : result.ms.toFixed(1) + " ms"}
          </b>{" "}
          · Local browser compute
        </span>
      </footer>
    </>
  );
}
