import { useState } from "react";
import type { Plan, ResultRow } from "../engine/planner";
import { displayDate, units } from "../utils/formatters";
function points(rows: ResultRow[]) {
  return rows[0].points.map((point, i) => {
    let end = 0,
      safety = 0,
      demand = 0,
      po = 0,
      receipt = 0,
      variance = 0;
    for (const r of rows) {
      const q = r.points[i];
      end += q.end;
      safety += q.safety;
      demand += q.demand;
      po += q.po;
      receipt += q.receipt;
      variance += (q.high - q.end) ** 2;
    }
    const width = Math.sqrt(variance);
    return {
      date: point.date,
      end,
      safety,
      demand,
      po,
      receipt,
      low: end - width,
      high: end + width,
    };
  });
}
export default function InventoryChart({ plan }: { plan: Plan }) {
  const [filter, setFilter] = useState("all"),
    [cursor, setCursor] = useState<number | null>(null);
  const { current, baseline } = plan,
    active = current.rows.some((r) => r.key === filter) ? filter : "all";
  const select = (rows: ResultRow[]) =>
    active === "all" ? rows : rows.filter((r) => r.key === active);
  const selected = select(current.rows),
    p = points(selected),
    b = points(select(baseline.rows));
  const min = Math.min(0, ...p.map((q) => q.low), ...b.map((q) => q.end)),
    max = Math.max(
      1,
      ...p.map((q) => q.high),
      ...b.map((q) => q.end),
      p[0].safety,
    );
  const left = 52,
    right = 858,
    top = 14,
    bottom = 194,
    x = (i: number) => left + ((right - left) * i) / (p.length - 1),
    y = (n: number) => top + ((max - n) / (max - min)) * (bottom - top);
  const coords = (i: number, v: number) => x(i) + "," + y(v);
  const focus = cursor === null ? null : Math.min(cursor, p.length - 1),
    q = focus === null ? null : p[focus];
  const choose = (client: number, svg: SVGSVGElement) => {
    const rect = svg.getBoundingClientRect();
    setCursor(
      Math.max(
        0,
        Math.min(
          p.length - 1,
          Math.round(
            ((((client - rect.left) / rect.width) * 880 - left) /
              (right - left)) *
              (p.length - 1),
          ),
        ),
      ),
    );
  };
  const danger = p.filter((q) => q.end < q.safety),
    first = selected
      .map((r) => r.breach)
      .filter((s): s is string => !!s)
      .sort()[0];
  const baseFirst = select(baseline.rows)
    .map((r) => r.breach)
    .filter((s): s is string => !!s)
    .sort()[0];
  return (
    <section className="card chart-card" aria-label="Inventory projection">
      <div className="section-title">
        <div>
          <div className="eyebrow">Inventory outlook</div>
          <h2>Projected on-hand inventory</h2>
        </div>
        <span className="badge">{p.length} days</span>
      </div>
      <div className="pills" aria-label="Filter chart by SKU">
        {[{ key: "all", sku: "All SKUs", location: "" }, ...current.rows].map(
          (r) => (
            <button
              type="button"
              aria-pressed={active === r.key}
              key={r.key}
              title={r.sku + " " + r.location}
              onClick={() => {
                setFilter(r.key);
                setCursor(null);
              }}
            >
              {r.sku}
              {r.key !== "all" &&
              current.rows.filter((it) => it.sku === r.sku).length > 1
                ? " · " + r.location
                : ""}
            </button>
          ),
        )}
      </div>
      <div className="legend">
        <span>
          <i className="line teal" />
          Scenario
        </span>
        <span>
          <i className="line slate" />
          Baseline
        </span>
        <span>
          <i className="line amber" />
          Safety stock
        </span>
        <span>
          <i className="dot" />
          PO receipt
        </span>
      </div>
      <svg
        className="plot"
        viewBox="0 0 880 225"
        preserveAspectRatio="none"
        role="slider"
        aria-label="Inventory projection day"
        aria-valuemin={1}
        aria-valuemax={p.length}
        aria-valuenow={(focus ?? 0) + 1}
        aria-valuetext={displayDate(p[focus ?? 0].date)}
        tabIndex={0}
        onFocus={() => setCursor((i) => i ?? 0)}
        onPointerMove={(e) => choose(e.clientX, e.currentTarget)}
        onPointerDown={(e) => choose(e.clientX, e.currentTarget)}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            setCursor((i) =>
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? p.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        p.length - 1,
                        (i ?? 0) + (e.key === "ArrowLeft" ? -1 : 1),
                      ),
                    ),
            );
          }
        }}
      >
        {[0, 1, 2, 3, 4].map((t) => {
          const n = min + (t * (max - min)) / 4;
          return (
            <g key={t}>
              <line x1={left} x2={right} y1={y(n)} y2={y(n)} stroke="#dbe5e5" />
              <text x={left - 8} y={y(n) + 4} textAnchor="end">
                {units(n)}
              </text>
            </g>
          );
        })}
        {danger.map((q) => {
          const i = p.indexOf(q),
            half = (right - left) / (p.length - 1) / 2,
            start = Math.max(left, x(i) - half);
          return (
            <rect
              key={i}
              x={start}
              y={y(q.safety)}
              width={Math.min(right, x(i) + half) - start}
              height={Math.max(0, bottom - y(q.safety))}
              fill="#e26b63"
              opacity=".12"
            />
          );
        })}
        {selected.every((r) => r.score.days > 0) && (
          <polygon
            points={[
              ...p.map((q, i) => coords(i, q.high)),
              ...p.map((q, i) => coords(i, q.low)).reverse(),
            ].join(" ")}
            fill="#c1e4df"
            opacity=".66"
          />
        )}
        <line
          x1={left}
          x2={right}
          y1={y(p[0].safety)}
          y2={y(p[0].safety)}
          stroke="#b16c10"
          strokeWidth="2"
          strokeDasharray="7 5"
        />
        <polyline
          points={p.map((q, i) => coords(i, q.end)).join(" ")}
          fill="none"
          stroke="#087c72"
          strokeWidth="3.4"
        />
        <polyline
          points={b.map((q, i) => coords(i, q.end)).join(" ")}
          fill="none"
          stroke="#536580"
          strokeWidth="1.5"
          strokeDasharray="4 5"
        />
        {p.map((q, i) =>
          q.receipt > 0 ? (
            <circle
              key={i}
              cx={x(i)}
              cy={y(q.end)}
              r="4.5"
              fill="#167c72"
              stroke="white"
              strokeWidth="1.5"
            />
          ) : null,
        )}
        {[0, Math.floor(p.length / 2), p.length - 1].map((i) => (
          <text
            key={i}
            x={x(i)}
            y={216}
            textAnchor={
              i === 0 ? "start" : i === p.length - 1 ? "end" : "middle"
            }
          >
            {displayDate(p[i].date)}
          </text>
        ))}
        {focus !== null && q && (
          <g>
            <line
              x1={x(focus)}
              x2={x(focus)}
              y1={top}
              y2={bottom}
              stroke="#24475a"
            />
            <circle cx={x(focus)} cy={y(q.end)} r="5" fill="#122c3a" />
          </g>
        )}
      </svg>
      <div className="hover-info" aria-live="polite">
        {q ? (
          <>
            <strong>{displayDate(q.date)}</strong>
            <span>Demand {units(q.demand)}</span>
            <span>PO receipt {units(q.receipt)}</span>
            <span>Ending on-hand {units(q.end)}</span>
            <span>Safety {units(q.safety)}</span>
            <b>
              {q.end <= 0
                ? "Stockout"
                : q.end < q.safety
                  ? "Below buffer"
                  : "Covered"}
            </b>
          </>
        ) : (
          <span>
            Touch the chart or use the arrow keys to inspect a day. Shading
            shows the approximate 95% range.
          </span>
        )}
      </div>
      <div className={"risk " + (first ? "attention" : "")}>
        <strong>
          {first
            ? "Buffer at risk from " + displayDate(first)
            : "Buffer covered throughout the projection"}
        </strong>
        <span>
          {active === "all" ? "Earliest SKU breach" : "Selected SKU"} · Baseline{" "}
          {baseFirst ? displayDate(baseFirst) : "covered"} · Scenario{" "}
          {first ? displayDate(first) : "covered"}
        </span>
      </div>
    </section>
  );
}
