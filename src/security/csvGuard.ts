import { dayNumber, isoDay, validDate } from "../utils/formatters";
import type { Dataset, Item, Funds } from "../engine/types";
export type Kind = "hda" | "inventory" | "finance";
export type Uploads = Record<Kind, File>;
const maxBytes = 10 * 1024 * 1024,
  maxRows = 100000;
export function safeCell(s: string) {
  return /^[\t\r]|^\s*[=+@-]/.test(s) ? "'" + s : s;
}
export function csvCell(v: string | number) {
  return '"' + safeCell(String(v)).replace(/"/g, '""') + '"';
}
export const invHeaders =
  "sku_id,sku_name,location_id,on_hand_qty,on_order_qty,current_safety_stock,lead_time_days,lead_time_std_days,unit_cost,selling_price,moq".split(
    ",",
  );
export const finHeaders =
  "guardrail_id,period_label,max_po_budget,working_capital_reserve,currency,priority_policy".split(
    ",",
  );
type Row = { line: number; cells: string[] };
export function rows(text: string): Row[] {
  const out: Row[] = [],
    s = text.replace(/^\uFEFF/, "");
  let fields: string[] = [],
    value = "",
    quoted = false,
    closed = false,
    line = 1,
    start = 1;
  function finish() {
    fields.push(value);
    if (fields.some((v) => v !== ""))
      out.push({ line: start, cells: fields.map(safeCell) });
    fields = [];
    value = "";
    closed = false;
    if (out.length > maxRows + 1) throw Error("CSV exceeds 100,000 data rows.");
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        value += c;
        if (c === "\n") line++;
      }
      continue;
    }
    if (c === ",") {
      fields.push(value);
      value = "";
      closed = false;
      continue;
    }
    if (c === "\r" || c === "\n") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      finish();
      line++;
      start = line;
      continue;
    }
    if (c === '"') {
      if (value || closed) throw Error("Row " + line + ": unexpected quote.");
      quoted = true;
      continue;
    }
    if (closed) throw Error("Row " + line + ": extra text after quote.");
    value += c;
  }
  if (quoted) throw Error("Row " + start + ": unfinished quoted cell.");
  finish();
  if (out.length < 2)
    throw Error("Row 1: include headers and at least one observation.");
  const headers = out[0].cells;
  if (headers.some((h) => !h) || new Set(headers).size !== headers.length)
    throw Error("Row 1: blank or duplicate column name.");
  for (const r of out.slice(1))
    if (r.cells.length !== headers.length)
      throw Error("Row " + r.line + ": column count differs from header.");
  return out;
}
function schema(head: string[], required: string[], optional: string[] = []) {
  const missing = required.filter((h) => !head.includes(h)),
    extra = head.filter((h) => ![...required, ...optional].includes(h));
  if (missing.length || extra.length)
    throw Error(
      "Row 1: " +
        [
          missing.length ? "missing " + missing.join(", ") : "",
          extra.length ? "unexpected " + extra.join(", ") : "",
        ]
          .filter(Boolean)
          .join(". ") +
        ".",
    );
}
function val(s: string, k: string, line: number, max = 1e9, integer = false) {
  if (
    !/^\d+(\.\d+)?$/.test(s.trim()) ||
    !Number.isFinite(Number(s)) ||
    Number(s) > max ||
    (integer && !Number.isInteger(Number(s)))
  )
    throw Error("Row " + line + ": invalid " + k + ".");
  return Number(s);
}
function amount(s: string, k: string, line: number) {
  if (!/^\d+(\.\d{1,2})?$/.test(s.trim()))
    throw Error("Row " + line + ": " + k + " needs at most two decimals.");
  return val(s, k, line);
}
function date(s: string, line: number) {
  if (!validDate(s))
    throw Error("Row " + line + ": use a valid ISO date (YYYY-MM-DD).");
  return s;
}
function label(s: string, line: number) {
  if (!s.trim() || s.length > 160)
    throw Error("Row " + line + ": missing or oversized identifier.");
  return safeCell(s).trim();
}
const key = (s: string, l: string) => JSON.stringify([s, l]);
function objects(rs: Row[]) {
  const header = rs[0].cells;
  return rs.slice(1).map((r) => ({
    line: r.line,
    v: Object.fromEntries(header.map((h, i) => [h, r.cells[i]])) as Record<
      string,
      string
    >,
  }));
}
export function parseReports(
  texts: Record<Kind, string>,
  mrp: string,
): Dataset {
  const notes: string[] = [];
  const inv = rows(texts.inventory),
    ih = inv[0].cells,
    legacy = ih.includes("on_hand_units");
  if (legacy)
    schema(ih, [
      "as_of_date",
      "sku_id",
      "location_id",
      "on_hand_units",
      "safety_stock_units",
      "supplier_lead_time_days",
      "open_order_units",
      "next_receipt_date",
      "next_receipt_units",
      "unit_cost",
    ]);
  else
    schema(ih, invHeaders, [
      "as_of_date",
      "next_receipt_date",
      "next_receipt_units",
    ]);
  if (legacy)
    notes.push(
      "Legacy inventory uses MOQ 1, zero lead-time variation and selling price equal to cost.",
    );
  const items: Item[] = objects(inv).map(({ v, line }) => {
    const num = (k: string, limit?: number, int?: boolean) =>
      val(v[k], k, line, limit, int);
    const sku = label(v.sku_id, line),
      cost = amount(v.unit_cost, "unit cost", line);
    const item: Item = {
      sku,
      name: legacy ? sku : label(v.sku_name, line),
      location: label(v.location_id, line),
      cost,
      price: legacy ? cost : amount(v.selling_price, "selling price", line),
      hand: num(legacy ? "on_hand_units" : "on_hand_qty"),
      onOrder: num(legacy ? "open_order_units" : "on_order_qty"),
      safety: num(legacy ? "safety_stock_units" : "current_safety_stock"),
      lead: num(
        legacy ? "supplier_lead_time_days" : "lead_time_days",
        365,
        true,
      ),
      leadSD: legacy ? 0 : num("lead_time_std_days", 365),
      moq: legacy ? 1 : num("moq", 1e6, true),
    };
    if (item.moq < 1 || cost <= 0)
      throw Error("Row " + line + ": MOQ and unit cost must be positive.");
    if (v.as_of_date) item.asOf = date(v.as_of_date, line);
    if (v.next_receipt_date) item.receiptDate = date(v.next_receipt_date, line);
    if (v.next_receipt_units !== undefined)
      item.receiptQty = num("next_receipt_units");
    if (
      (item.receiptQty ?? 0) > item.onOrder ||
      ((item.receiptQty ?? 0) > 0 && !item.receiptDate)
    )
      throw Error(
        "Row " +
          line +
          ": dated receipt must fit the open order quantity and have a date.",
      );
    return item;
  });
  const fr = rows(texts.finance),
    fh = fr[0].cells;
  let funds: Funds;
  if (fh.includes("working_capital_limit")) {
    schema(fh, [
      "as_of_date",
      "working_capital_limit",
      "procurement_budget",
      "holding_cost_per_unit_month",
      "shortage_cost_per_unit",
    ]);
    const candidates = objects(fr).map(({ v, line }) => ({
      d: date(v.as_of_date, line),
      cap: Math.min(
        amount(v.working_capital_limit, "working capital", line),
        amount(v.procurement_budget, "procurement budget", line),
      ),
    }));
    if (new Set(candidates.map((v) => v.d)).size !== candidates.length)
      throw Error("Financial report has duplicate snapshot dates.");
    const snap = candidates
      .filter((v) => v.d <= mrp)
      .sort((a, b) => b.d.localeCompare(a.d))[0];
    if (!snap)
      throw Error("Select an MRP date with a valid financial snapshot.");
    funds = {
      id: "Legacy",
      period: snap.d,
      cap: snap.cap,
      reserve: 0,
      currency: "INR",
      policy: "margin_at_risk",
    };
    notes.push(
      "Legacy finance uses the lower of working capital and procurement budget, with zero reserve.",
    );
  } else {
    schema(fh, finHeaders);
    if (fr.length !== 2)
      throw Error("Row 3: provide one active financial guardrail.");
    const { v, line } = objects(fr)[0];
    if (
      !/^[A-Z]{3}$/.test(v.currency) ||
      v.priority_policy !== "margin_at_risk"
    )
      throw Error(
        "Row " +
          line +
          ": use a three-letter currency and margin_at_risk policy.",
      );
    funds = {
      id: label(v.guardrail_id, line),
      period: label(v.period_label, line),
      cap: amount(v.max_po_budget, "max_po_budget", line),
      reserve: amount(
        v.working_capital_reserve,
        "working_capital_reserve",
        line,
      ),
      currency: v.currency,
      policy: v.priority_policy,
    };
  }
  const input = rows(texts.hda),
    h = input[0].cells,
    seriesMaps = items.map(() => new Map<number, number>()),
    index = new Map(items.map((it, i) => [key(it.sku, it.location), i]));
  if (index.size !== items.length) {
    const seen = new Set<string>();
    const i = items.findIndex((it) => {
      const k = key(it.sku, it.location);
      if (seen.has(k)) return true;
      seen.add(k);
      return false;
    });
    throw Error(
      "Row " + inv[i + 1].line + ": duplicate SKU/location snapshot.",
    );
  }
  if (h[0] === "date" && !h.includes("sku_id")) {
    const names = items.map((it) => it.sku + "@" + it.location);
    schema(h, ["date", ...names]);
    const cols = names.map((n) => h.indexOf(n));
    for (const { cells, line } of input.slice(1)) {
      const t = dayNumber(date(cells[0], line));
      if (seriesMaps[0].has(t)) throw Error("Row " + line + ": duplicate day.");
      for (let j = 0; j < items.length; j++)
        seriesMaps[j].set(t, val(cells[cols[j]], names[j], line));
    }
  } else {
    const v1 = h.includes("actual_sales_units"),
      dateKey = v1 ? "period_date" : "date",
      qty = v1 ? "actual_sales_units" : "demand_qty";
    schema(
      h,
      [dateKey, "sku_id", "location_id", qty],
      v1 ? ["available_to_sell_units", "stockout_flag", "promotion_index"] : [],
    );
    for (const { v, line } of objects(input)) {
      const i = index.get(
        key(label(v.sku_id, line), label(v.location_id, line)),
      );
      if (i === undefined)
        throw Error("Row " + line + ": SKU/location missing from inventory.");
      const t = dayNumber(date(v[dateKey], line));
      if (seriesMaps[i].has(t))
        throw Error("Row " + line + ": duplicate SKU/location/day.");
      seriesMaps[i].set(t, val(v[qty], qty, line));
    }
    if (v1)
      notes.push(
        "Legacy HDA uses observed sales. Stockout flags identify potentially censored observations.",
      );
  }
  const series = seriesMaps.map((m, i) => {
    const days = [...m.keys()].sort((a, b) => a - b);
    if (!days.length) throw Error("Missing demand for " + items[i].sku + ".");
    if (days.at(-1)! - days[0] + 1 !== days.length)
      throw Error(
        items[i].sku +
          ": include each calendar day. Enter zero only for a confirmed zero-demand day.",
      );
    return { first: days[0], values: days.map((d) => m.get(d)!) };
  });
  return {
    items,
    series,
    funds,
    demandRows: input.length - 1,
    dates: new Set(seriesMaps.flatMap((m) => [...m.keys()])).size,
    notes,
  };
}
export async function readReports(files: Uploads) {
  const result = {} as Record<Kind, string>;
  for (const k of ["hda", "inventory", "finance"] as Kind[]) {
    const f = files[k];
    if (!f || !f.name.toLowerCase().endsWith(".csv") || f.size > maxBytes)
      throw Error(k + ": select a .csv file up to 10 MB.");
    try {
      result[k] = new TextDecoder("utf-8", { fatal: true }).decode(
        await f.arrayBuffer(),
      );
    } catch {
      throw Error(k + ": save the CSV as UTF-8.");
    }
  }
  return result;
}
export function templates(d: Dataset): Record<Kind, string> {
  const write = (rs: (string | number)[][]) =>
    rs.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  return {
    hda: write([
      ["date", ...d.items.map((it) => it.sku + "@" + it.location)],
      ...d.series[0].values.map((_, i) => [
        isoDay(d.series[0].first + i),
        ...d.series.map((s) => s.values[i]),
      ]),
    ]),
    inventory: write([
      [...invHeaders, "as_of_date", "next_receipt_date", "next_receipt_units"],
      ...d.items.map((it) => [
        it.sku,
        it.name,
        it.location,
        it.hand,
        it.onOrder,
        it.safety,
        it.lead,
        it.leadSD,
        it.cost,
        it.price,
        it.moq,
        it.asOf ?? "",
        it.receiptDate ?? "",
        it.receiptQty ?? 0,
      ]),
    ]),
    finance: write([
      finHeaders,
      [
        d.funds.id,
        d.funds.period,
        d.funds.cap,
        d.funds.reserve,
        d.funds.currency,
        d.funds.policy,
      ],
    ]),
  };
}
