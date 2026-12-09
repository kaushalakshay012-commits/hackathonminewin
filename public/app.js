const numberFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short" });
const $ = (id) => document.getElementById(id);
const state = {
  hda: null,
  inventory: null,
  finance: null,
  pending: {},
  pendingValidated: false,
  demo: true,
  lastCalc: null,
  appliedSafety: null,
  lastRun: null
};
const Z_BY_LEVEL = { 90: 1.282, 95: 1.645, 98: 2.054, 99: 2.326 };
const horizonNames = { 1: "Today", 7: "This week", 90: "This quarter", 365: "Next 12 months" };

function localISO(d) {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 10);
}
function addDays(date, n) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d;
}
function isoDay(d) { return localISO(d); }
function parseNumber(v, fallback = NaN) {
  if (v === undefined || v === null || String(v).trim() === "") return fallback;
  const n = Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : fallback;
}
function parseFlag(v) {
  const s = String(v || "").trim().toLowerCase();
  return ["1", "true", "yes", "y", "stockout"].includes(s);
}
function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error("CSV needs a header row and at least one data row.");
  const headers = rows[0].map(h => h.trim());
  const data = rows.slice(1).map((r, idx) => {
    if (r.length !== headers.length) throw new Error("Row " + (idx + 2) + " has " + r.length + " cells; expected " + headers.length + ".");
    const obj = {};
    headers.forEach((h, i) => obj[h] = r[i]);
    return obj;
  });
  return { headers, data };
}
function validateCSV(type, parsed) {
  const schemas = {
    hda: ["period_date", "sku_id", "location_id", "actual_sales_units", "available_to_sell_units", "stockout_flag", "promotion_index"],
    inventory: ["as_of_date", "sku_id", "location_id", "on_hand_units", "safety_stock_units", "supplier_lead_time_days", "open_order_units", "next_receipt_date", "next_receipt_units", "unit_cost"],
    finance: ["as_of_date", "working_capital_limit", "procurement_budget", "holding_cost_per_unit_month", "shortage_cost_per_unit"]
  };
  const missing = schemas[type].filter(h => !parsed.headers.includes(h));
  if (missing.length) throw new Error("Missing template columns: " + missing.join(", "));
  if (parsed.data.length > 50000) throw new Error("Please upload 50,000 rows or fewer per report.");
  if (type === "hda") {
    const seen = new Set();
    parsed.data.forEach((r, i) => {
      if (!r.period_date || !/^\d{4}-\d{2}-\d{2}$/.test(r.period_date)) throw new Error("HDA row " + (i + 2) + ": period_date must use YYYY-MM-DD.");
      if (!r.sku_id || !r.location_id) throw new Error("HDA row " + (i + 2) + ": SKU and location are required.");
      if (!Number.isFinite(parseNumber(r.actual_sales_units)) || parseNumber(r.actual_sales_units) < 0) throw new Error("HDA row " + (i + 2) + ": actual_sales_units must be a number zero or higher.");
      if (parseFlag(r.stockout_flag) && (!Number.isFinite(parseNumber(r.available_to_sell_units)) || parseNumber(r.available_to_sell_units) < 0)) throw new Error("HDA row " + (i + 2) + ": available_to_sell_units is needed for stockout rows.");
      const key = [r.period_date, r.sku_id, r.location_id].join("|");
      if (seen.has(key)) throw new Error("Duplicate HDA date/SKU/location at row " + (i + 2) + ".");
      seen.add(key);
    });
  }
  if (type === "inventory") {
    const seen = new Set();
    parsed.data.forEach((r, i) => {
      if (!r.sku_id || !r.location_id) throw new Error("Inventory row " + (i + 2) + ": SKU and location are required.");
      ["on_hand_units", "safety_stock_units", "supplier_lead_time_days", "open_order_units", "next_receipt_units", "unit_cost"].forEach(k => {
        if (!Number.isFinite(parseNumber(r[k])) || parseNumber(r[k]) < 0) throw new Error("Inventory row " + (i + 2) + ": " + k + " must be a number zero or higher.");
      });
      if (!r.as_of_date || !/^\d{4}-\d{2}-\d{2}$/.test(r.as_of_date)) throw new Error("Inventory row " + (i + 2) + ": as_of_date must use YYYY-MM-DD.");
      if (r.next_receipt_date && !/^\d{4}-\d{2}-\d{2}$/.test(r.next_receipt_date)) throw new Error("Inventory row " + (i + 2) + ": next_receipt_date must use YYYY-MM-DD or be blank.");
      const key = [r.sku_id, r.location_id].join("|");
      if (seen.has(key)) throw new Error("Inventory must contain one current snapshot per SKU/location.");
      seen.add(key);
    });
  }
  if (type === "finance") {
    parsed.data.forEach((r, i) => {
      ["working_capital_limit", "procurement_budget", "holding_cost_per_unit_month", "shortage_cost_per_unit"].forEach(k => {
        if (!Number.isFinite(parseNumber(r[k])) || parseNumber(r[k]) < 0) throw new Error("Financial row " + (i + 2) + ": " + k + " must be a number zero or higher.");
      });
      if (!r.as_of_date || !/^\d{4}-\d{2}-\d{2}$/.test(r.as_of_date)) throw new Error("Financial row " + (i + 2) + ": as_of_date must use YYYY-MM-DD.");
    });
  }
  return parsed.data;
}

function makeDemoData() {
  const now = new Date();
  const today = localISO(now);
  const start = new Date(now.getTime());
  start.setDate(start.getDate() - 364);
  const hda = [];
  for (let i = 0; i < 365; i++) {
    const d = new Date(start.getTime());
    d.setDate(d.getDate() + i);
    const weekday = d.getDay();
    const seasonal = [0.82, 0.9, 0.97, 1.02, 1.08, 1.2, 1.02][weekday];
    const trend = 1 + (i / 365) * 0.08;
    const shock = (i > 278 && i < 292) ? 1.34 : 1;
    const raw = Math.max(0, Math.round((142 + Math.sin(i / 17) * 8 + Math.cos(i / 43) * 5) * seasonal * trend * shock));
    const stockout = (i % 31 === 0 || i % 47 === 0);
    const cap = stockout ? Math.max(0, raw - 18 - (i % 7)) : raw;
    hda.push({
      period_date: isoDay(d), sku_id: "SKU-100", location_id: "PUNE-01",
      actual_sales_units: String(stockout ? cap : raw),
      available_to_sell_units: String(stockout ? cap : ""),
      stockout_flag: stockout ? "1" : "0",
      promotion_index: String(i % 49 === 4 ? 1.15 : 1)
    });
  }
  const receipt = new Date(now.getTime());
  receipt.setDate(receipt.getDate() + 5);
  const inventory = [{
    as_of_date: today, sku_id: "SKU-100", location_id: "PUNE-01",
    on_hand_units: "1960", safety_stock_units: "1200", supplier_lead_time_days: "14",
    open_order_units: "400", next_receipt_date: isoDay(receipt), next_receipt_units: "350", unit_cost: "14"
  }];
  const finance = [{
    as_of_date: today, working_capital_limit: "250000", procurement_budget: "50000",
    holding_cost_per_unit_month: "0.18", shortage_cost_per_unit: "3.5"
  }];
  return { hda, inventory, finance };
}
function setDemo() {
  const demo = makeDemoData();
  state.pending = {};
  state.pendingValidated = false;
  document.querySelectorAll("input[data-upload]").forEach(input=>input.value="");
  state.hda = demo.hda;
  state.inventory = demo.inventory;
  state.finance = demo.finance;
  state.demo = true;
  ["hda", "inventory", "finance"].forEach(k => {
    const el = $(k + "Status");
    el.textContent = "Demo sample loaded · " + (k === "hda" ? "365 daily rows" : k === "inventory" ? "SKU/location" : "budget guardrail");
    el.classList.remove("error-text");
  });
  $("validationMessage").textContent = "Demo data loaded. Upload all three template-matched CSVs to replace it.";
  $("validationMessage").className = "validation-message";
  updateDashboard();
  renderDataStatus();
}

function groupHda(rows) {
  const map = new Map();
  rows.forEach(r => {
    const key = String(r.sku_id).trim() + "|" + String(r.location_id).trim();
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({
      date: r.period_date,
      sales: parseNumber(r.actual_sales_units, 0),
      cap: parseNumber(r.available_to_sell_units, NaN),
      stockout: parseFlag(r.stockout_flag),
      promotion: parseNumber(r.promotion_index, 1)
    });
  });
  map.forEach(arr => arr.sort((a,b) => a.date.localeCompare(b.date)));
  return map;
}
function mean(arr) { return arr.length ? arr.reduce((s,v)=>s+v,0)/arr.length : 0; }
function sd(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s,x)=>s+(x-m)*(x-m),0)/(arr.length-1));
}
function percentile(arr, p) {
  if (!arr.length) return 0;
  const a = arr.slice().sort((x,y)=>x-y);
  return a[Math.min(a.length-1, Math.max(0, Math.floor((a.length-1)*p)))];
}
function holtForecast(values, h) {
  if (!values.length) return Array(h).fill(0);
  if (values.length < 3) return Array(h).fill(Math.max(0, mean(values)));
  let level = values[0], trend = values[1] - values[0];
  const alpha = 0.32, beta = 0.12;
  for (let i=1;i<values.length;i++) {
    const prevLevel = level;
    level = alpha * values[i] + (1-alpha) * (level + trend);
    trend = beta * (level - prevLevel) + (1-beta) * trend;
  }
  const damp = 0.92;
  let sumDamp = 0, dampPow = 1;
  const out = [];
  for (let k=1;k<=h;k++) {
    dampPow *= damp;
    sumDamp += dampPow;
    out.push(Math.max(0, level + trend * sumDamp));
  }
  return out;
}
function weekdaySeasonal(values, dates, h, startDate) {
  if (!values.length) return Array(h).fill(0);
  const last = values.slice(-56);
  const lastDates = dates.slice(-56);
  const overall = mean(last);
  const buckets = Array.from({length:7},()=>[]);
  last.forEach((v,i) => buckets[new Date(lastDates[i] + "T12:00:00").getDay()].push(v));
  return Array.from({length:h},(_,i) => {
    const d = addDays(startDate, i);
    return Math.max(0, mean(buckets[d.getDay()]) || overall);
  });
}
function logFactorial(n) {
  if (n < 2) return 0;
  let x = 0;
  for (let i=2;i<=Math.min(n,4000);i++) x += Math.log(i);
  if (n > 4000) {
    const k = n;
    x = (k + 0.5) * Math.log(k) - k + 0.5 * Math.log(2 * Math.PI) + 1/(12*k);
  }
  return x;
}
function logPois(k, lambda) {
  if (lambda <= 0) return k === 0 ? 0 : -Infinity;
  return -lambda + k * Math.log(lambda) - logFactorial(k);
}
function logSumExp(xs) {
  const m = Math.max(...xs);
  if (!Number.isFinite(m)) return -Infinity;
  return m + Math.log(xs.reduce((s,x)=>s+Math.exp(x-m),0));
}
function logPoissonTail(k, lambda) {
  if (k <= 0) return 0;
  if (lambda < 1e-8) return -745;
  const stop = Math.max(k, Math.ceil(lambda + 12 * Math.sqrt(lambda + 1) + 40));
  const terms = [];
  for (let n=k;n<=stop;n++) terms.push(logPois(n,lambda));
  return Math.min(0, logSumExp(terms));
}
function fitCensoredPoisson(rows) {
  const unc = rows.filter(r => !r.stockout).map(r => r.sales);
  const priorMean = Math.max(0.1, mean(unc) || mean(rows.map(r=>r.sales)));
  const shape = 4, rate = shape / priorMean;
  const upper = Math.max(5, percentile(rows.map(r=>Math.max(r.sales,Number.isFinite(r.cap)?r.cap:0)),0.99) * 4 + 10);
  const objective = (lambda) => {
    let ll = (shape - 1) * Math.log(Math.max(lambda,1e-8)) - rate * lambda;
    rows.forEach(r => {
      if (r.stockout && Number.isFinite(r.cap)) ll += logPoissonTail(Math.max(0,Math.ceil(r.cap)),lambda);
      else ll += logPois(Math.max(0,Math.round(r.sales)),lambda);
    });
    return ll;
  };
  let lo=0.01, hi=upper, gr=(Math.sqrt(5)-1)/2;
  let c=hi-gr*(hi-lo), d=lo+gr*(hi-lo), fc=objective(c), fd=objective(d);
  for(let i=0;i<70;i++) {
    if(fc>fd) { hi=d; d=c; fd=fc; c=hi-gr*(hi-lo); fc=objective(c); }
    else { lo=c; c=d; fc=fd; d=lo+gr*(hi-lo); fd=objective(d); }
  }
  return (lo+hi)/2;
}
function censoredConditionalMean(cap, lambda) {
  const c = Math.max(1,Math.ceil(cap));
  const logDen = logPoissonTail(c,lambda);
  const logNum = logPoissonTail(c-1,lambda);
  const ratio = Math.exp(Math.min(30,logNum-logDen));
  return Math.max(c,lambda*ratio);
}
function adjustedStockoutSeries(rows) {
  const lambda = fitCensoredPoisson(rows);
  return rows.map(r => {
    if (!r.stockout || !Number.isFinite(r.cap)) return r.sales;
    const conditional = censoredConditionalMean(r.cap,lambda);
    return Math.max(r.sales,conditional);
  });
}
function seasonalHolt(values, dates, h, startDate) {
  const base = holtForecast(values, h);
  const sample = values.slice(-56), sampleDates = dates.slice(-56);
  const overall = mean(sample) || 1;
  const factors = Array.from({length:7},(_,day) => {
    const vals = sample.filter((_,i)=>new Date(sampleDates[i]+"T12:00:00").getDay()===day);
    return Math.max(0.65,Math.min(1.45,(mean(vals)||overall)/overall));
  });
  return base.map((v,i) => Math.max(0,v*factors[addDays(startDate,i).getDay()]));
}
function modelForecast(rows, model, h, startDate) {
  const dates = rows.map(r=>r.date), baseValues = rows.map(r=>r.sales);
  let values = baseValues;
  if (model === "stockout") values = adjustedStockoutSeries(rows);
  if (model === "seasonal") return weekdaySeasonal(values,dates,h,startDate);
  return seasonalHolt(values,dates,h,startDate);
}
function scoreModel(groups) {
  const candidates=["ets","seasonal","stockout"];
  const errors = Object.fromEntries(candidates.map(c=>[c,{abs:0,den:0,n:0}]));
  groups.forEach(rows=>{
    if(rows.length<45) return;
    const cut=Math.max(14,Math.floor(rows.length*0.8));
    const train=rows.slice(0,cut), actual=rows.slice(cut);
    const preds=candidates.map(m=>[m,modelForecast(train,m,actual.length,addDays(train[train.length-1].date,1))]);
    preds.forEach(([m,p])=>actual.forEach((r,i)=>{
      errors[m].abs+=Math.abs(r.sales-p[i]);
      errors[m].den+=Math.abs(r.sales);
      errors[m].n++;
    }));
  });
  let best="ets", bestScore=Infinity;
  candidates.forEach(m=>{
    const score=errors[m].den ? errors[m].abs/errors[m].den : Infinity;
    if(score<bestScore){bestScore=score;best=m;}
  });
  return {model:best,wape:Number.isFinite(bestScore)?bestScore:null,errors};
}
function summarizeData() {
  const grouped = groupHda(state.hda || []);
  const inventory = new Map((state.inventory||[]).map(r=>[String(r.sku_id).trim()+"|"+String(r.location_id).trim(),r]));
  return { grouped, inventory };
}
function computeForecast({modelChoice,horizon,planningDate,scenario,serviceLevel}) {
  const raw=summarizeData();
  const grouped=new Map();
  raw.grouped.forEach((rows,key)=>{
    const history=rows.filter(r=>r.date<=planningDate);
    if(history.length) grouped.set(key,history);
  });
  const inventory=raw.inventory;
  if(!grouped.size || !inventory.size) throw new Error("Upload valid HDA and inventory reports.");
  if((state.inventory||[]).some(r=>r.as_of_date&&r.as_of_date>planningDate)) throw new Error("Planning date is before the uploaded inventory snapshot. Choose an MRP date on or after the snapshot date.");
  const chosen = modelChoice==="auto" ? scoreModel(Array.from(grouped.values())).model : modelChoice;
  const allDaily=[];
  let totalDemand=0,totalOnHand=0,totalSafety=0,totalRecommended=0,totalUnitCost=0,earliestSafety=null,earliestZero=null;
  let totalLeadWeighted=0,weightLead=0,stockoutRows=0;
  const z=Z_BY_LEVEL[serviceLevel]||Z_BY_LEVEL[95];
  const groupRows=[];
  grouped.forEach((rows,key)=>{
    const inv=inventory.get(key);
    if(!inv) return;
    const startOnHand=parseNumber(inv.on_hand_units,0);
    const currentSafety=parseNumber(inv.safety_stock_units,0);
    const lead=Math.max(1,parseNumber(inv.supplier_lead_time_days,1));
    const cost=parseNumber(inv.unit_cost,0);
    const adjusted=chosen==="stockout"?adjustedStockoutSeries(rows):rows.map(r=>r.sales);
    const histMean=mean(adjusted.slice(-90));
    const recSafety=Math.ceil(z*sd(adjusted.slice(-90))*Math.sqrt(lead));
    const displayedRec=Math.max(0,recSafety);
    let forecasts=modelForecast(rows,chosen,Math.max(365,horizon),addDays(planningDate,0));
    if(scenario==="demand"||scenario==="combined") forecasts=forecasts.map((v,i)=>v*(i>=2?1.25:1));
    const nextReceiptDate=String(inv.next_receipt_date||"");
    const receiptQty=parseNumber(inv.next_receipt_units,0);
    const supplierDelay=(scenario==="supplier"||scenario==="combined")?7:0;
    const effectiveReceipt=nextReceiptDate ? isoDay(addDays(nextReceiptDate,supplierDelay)) : "";
    let balance=startOnHand;
    const daily=[];
    for(let i=0;i<forecasts.length;i++) {
      const date=isoDay(addDays(planningDate,i));
      balance-=forecasts[i];
      if(effectiveReceipt && date===effectiveReceipt) balance+=receiptQty;
      if(i===0) totalDemand+=forecasts[i];
      if(balance<displayedRec && !earliestSafety) earliestSafety=date;
      if(balance<0 && !earliestZero) earliestZero=date;
      daily.push({date,demand:forecasts[i],inventory:balance,currentSafety,recommendedSafety:displayedRec});
      if(i<horizon) totalDemand+=i===0?0:forecasts[i];
    }
    const allDemand=forecasts.slice(0,horizon).reduce((s,v)=>s+v,0);
    totalDemand-=0;
    totalOnHand+=startOnHand;
    totalSafety+=currentSafety;
    totalRecommended+=displayedRec;
    totalUnitCost+=cost;
    totalLeadWeighted+=lead*Math.max(1,histMean);
    weightLead+=Math.max(1,histMean);
    stockoutRows+=rows.filter(r=>r.stockout).length;
    allDaily.push(...daily.slice(0,14));
    const endIndex=Math.min(horizon-1,daily.length-1);
    const endingBalance=daily[endIndex] ? daily[endIndex].inventory : startOnHand;
    groupRows.push({key,sku:rows[0].sku_id,location:rows[0].location_id,meanDemand:histMean,currentSafety,recommendedSafety:displayedRec,lead,cost,inventory:startOnHand,openOrders:parseNumber(inv.open_order_units,0),receiptQty,receiptDate:effectiveReceipt,forecasts,ending:endingBalance,recOrder:Math.max(0,Math.ceil(displayedRec-endingBalance))});
  });
  const dailyByDate=new Map();
  allDaily.forEach(d=>{
    if(!dailyByDate.has(d.date)) dailyByDate.set(d.date,{date:d.date,demand:0,inventory:0,safety:0});
    const x=dailyByDate.get(d.date); x.demand+=d.demand; x.inventory+=d.inventory; x.safety+=d.currentSafety;
  });
  const chart=Array.from(dailyByDate.values()).sort((a,b)=>a.date.localeCompare(b.date));
  const demandSeries=[];
  const allForecastLength=Math.min(365,Math.max(1,horizon));
  const totalShownDemand=groupRows.reduce((s,g)=>s+g.forecasts.slice(0,horizon).reduce((a,b)=>a+b,0),0);
  const avgDaily=totalShownDemand/Math.max(1,horizon);
  const totalOpenOrders=groupRows.reduce((s,g)=>s+g.openOrders,0);
  const replenishmentGap=groupRows.reduce((s,g)=>s+g.recOrder,0);
  const totalBudget=parseNumber(state.finance?.[0]?.procurement_budget,0);
  const workingCapital=parseNumber(state.finance?.[0]?.working_capital_limit,0);
  const unitCostWeighted=groupRows.reduce((s,g)=>s+g.cost*g.recOrder,0);
  const orderCost=unitCostWeighted;
  const availableCapital=Math.min(totalBudget,workingCapital);
  const affordable=orderCost<=availableCapital || orderCost===0;
  const cover=avgDaily>0?totalOnHand/avgDaily:0;
  return {
    model:chosen,horizon,planningDate,scenario,serviceLevel,chart,groups:groupRows,totalDemand:totalShownDemand,
    dailyDemand:mean(groupRows.map(g=>g.forecasts[0]||0)),totalOnHand,totalSafety,totalRecommended,
    totalLead:weightLead?totalLeadWeighted/weightLead:14,cover,earliestSafety,earliestZero,
    totalOpenOrders,orderCost,availableCapital,affordable,stockoutRows,replenishmentGap,
    demo:state.demo,backtest:(()=>{const score=scoreModel(Array.from(grouped.values())).errors[chosen];return score&&score.den?score.abs/score.den:null;})()
  };
}
function formatUnits(v) { return numberFmt.format(Math.max(0,Math.round(v||0))) + " units"; }
function formatMoney(v) { return "₹" + numberFmt.format(Math.max(0,Math.round(v||0))); }
function displayDate(iso) { if(!iso)return "—"; return dateFmt.format(new Date(iso+"T12:00:00")); }
function labelModel(m) {
  return ({ets:"ETS · Holt trend",seasonal:"Seasonal naïve · weekday",stockout:"IASCF-inspired · stockout-aware",auto:"Auto-select"})[m]||m;
}
function renderChart(chart,totalSafety,scenario) {
  const data=chart.slice(0,14);
  if(!data.length) return "<div class='empty-chart'>Inventory projection will appear after validation.</div>";
  const w=720,h=170,left=48,right=8,top=12,bottom=30;
  const vals=data.map(d=>d.inventory);
  const max=Math.max(...vals,totalSafety,1)*1.1;
  const min=Math.min(0,...vals,totalSafety);
  const y=(v)=>top+(max-v)/(max-min||1)*(h-top-bottom);
  const x=(i)=>left+i*(w-left-right)/Math.max(1,data.length-1);
  const points=data.map((d,i)=>x(i)+","+y(d.inventory)).join(" ");
  const area=left+","+y(0)+" "+points+" "+x(data.length-1)+","+y(0);
  const ticks=[max,(max+min)/2,min];
  let svg="<svg viewBox='0 0 "+w+" "+h+"' role='img' aria-label='Projected inventory compared with safety stock'>";
  svg+="<defs><linearGradient id='areaFill' x1='0' x2='0' y1='0' y2='1'><stop offset='0' stop-color='#7757b5' stop-opacity='.16'/><stop offset='1' stop-color='#7757b5' stop-opacity='0'/></linearGradient></defs>";
  ticks.forEach(v=>{svg+="<line class='chart-axis' x1='"+left+"' x2='"+(w-right)+"' y1='"+y(v)+"' y2='"+y(v)+"'/><text class='chart-label' x='2' y='"+(y(v)+3)+"'>"+numberFmt.format(Math.round(v))+"</text>";});
  svg+="<line class='chart-safety' x1='"+left+"' x2='"+(w-right)+"' y1='"+y(totalSafety)+"' y2='"+y(totalSafety)+"'/>";
  svg+="<polygon class='chart-area' points='"+area+"'/><polyline class='chart-line' points='"+points+"'/>";
  data.forEach((d,i)=>{if(i===0||i===data.length-1||i%3===0)svg+="<circle class='chart-point' cx='"+x(i)+"' cy='"+y(d.inventory)+"' r='3.5'/><text class='chart-label' text-anchor='middle' x='"+x(i)+"' y='"+(h-8)+"'>"+displayDate(d.date)+"</text>";});
  svg+="</svg>";
  return svg;
}
function renderActions(result) {
  const gap=result.replenishmentGap;
  const first=gap>0
    ? ["Protect the recommended buffer","Raise a replenishment proposal for about "+formatUnits(gap)+". Check the order date against the "+Math.round(result.totalLead)+"-day lead time.","PRIORITY 1"]
    : ["Review the upcoming demand pattern","Compare the selected forecast with recent actuals before releasing the next plan.","TODAY"];
  const second=result.earliestSafety
    ? ["Check inbound supply timing","Confirm the next receipt date and supplier commitment before the projected safety-stock breach on "+displayDate(result.earliestSafety)+".","SUPPLY RISK"]
    : ["Monitor the buffer","Inventory remains above the recommended safety stock in the displayed projection.","WATCH"];
  const third=!result.affordable
    ? ["Recheck the working-capital guardrail","The estimated replenishment cost exceeds the uploaded procurement limit; compare lower-cost or staged options.","BUDGET"]
    : ["Review stockout-censored history",""+result.stockoutRows+" HDA periods are marked as stockouts; validate those flags before relying on adjusted demand.","DATA CHECK"];
  const arr=[first,second,third];
  $("actionList").innerHTML=arr.map((a,i)=>"<article class='action-item'><div class='action-number'>0"+(i+1)+"</div><div><strong>"+a[0]+"</strong><span>"+a[1]+"</span></div><div class='action-tag'>"+a[2]+"</div></article>").join("");
}
function renderDataStatus() {
  const reportDefs=[
    ["HDA demand history",state.hda||[],"period_date","daily observations"],
    ["Inventory report",state.inventory||[],"as_of_date","SKU/location snapshots"],
    ["Financial constraints",state.finance||[],"as_of_date","budget guardrail rows"]
  ];
  $("dataStatusGrid").innerHTML=reportDefs.map(([name,rows,dateField,label])=>{
    const dates=rows.map(r=>r[dateField]).filter(Boolean).sort();
    const span=dates.length?(displayDate(dates[0])+" – "+displayDate(dates[dates.length-1])):"No data";
    return "<div class='data-status'><strong>"+name+"</strong><span>"+rows.length+" "+label+" · "+span+"</span></div>";
  }).join("");
  $("dataCount").textContent=state.demo?"Synthetic demo data · not company data":"Uploaded CSVs validated · files stay in this browser";
}
function updateDashboard() {
  if(!state.hda||!state.inventory||!state.finance)return;
  const planningDate=$("planningDate").value||localISO(new Date());
  const modelChoice=$("forecastModel").value;
  const horizon=Number($("forecastHorizon").value);
  const scenario=$("scenarioSelect").value;
  const serviceLevel=Number($("serviceLevel").value);
  let result;
  try { result=computeForecast({modelChoice,horizon,planningDate,scenario,serviceLevel}); }
  catch(e) { showToast(e.message); return; }
  state.lastCalc=result;
  const hTitle=horizonNames[horizon]||"Selected period";
  $("horizonTitle").textContent=hTitle==="Today"?"Today’s demand forecast":hTitle+" demand forecast";
  $("asOfChip").textContent="MRP DATE · "+displayDate(planningDate).toUpperCase();
  $("demandKpi").textContent=formatUnits(result.totalDemand);
  const previous=Number(localStorage.getItem("mydpyojana_last_demand")||0);
  if(previous>0) {
    const pct=(result.dailyDemand-previous)/previous*100;
    $("changeKpi").textContent=(pct>=0?"↑ ":"↓ ")+Math.abs(pct).toFixed(1)+"% vs last saved run";
  } else $("changeKpi").textContent="Daily average "+formatUnits(result.dailyDemand);
  $("inventoryKpi").textContent=formatUnits(result.totalOnHand);
  $("safetyKpi").textContent=formatUnits(result.totalSafety);
  $("coverKpi").textContent=Math.round(result.cover)+" days cover";
  $("recommendedSafety").textContent=formatUnits(result.totalRecommended);
  const delta=result.totalRecommended-result.totalSafety;
  $("safetyDelta").textContent=(delta>=0?"Suggested increase: +":"Suggested decrease: ")+formatUnits(Math.abs(delta));
  $("chartRange").textContent="Next "+Math.min(14,horizon)+" days";
  $("chartWrap").innerHTML=renderChart(result.chart,result.totalSafety,scenario);
  $("scenarioHint").textContent=({baseline:"Baseline forecast from the selected model.",demand:"Demand uplift applied after day 2.",supplier:"Next receipt delayed by 7 days.",combined:"Demand uplift and receipt delay combined."})[scenario];
  const risk=$("riskBanner"); risk.classList.toggle("critical",!!result.earliestZero);
  if(result.earliestZero) {
    $("riskTitle").textContent="Projected stockout on "+displayDate(result.earliestZero);
    $("riskDetail").textContent="Inventory is projected below zero after demand and known receipt assumptions.";
  } else if(result.earliestSafety) {
    $("riskTitle").textContent="Safety-stock breach projected "+displayDate(result.earliestSafety);
    $("riskDetail").textContent="The selected scenario consumes the current buffer; this is a buffer warning, not yet a stockout.";
  } else {
    $("riskTitle").textContent="Inventory remains above safety stock in the projection";
    $("riskDetail").textContent="Current safety stock is "+formatUnits(result.totalSafety)+" across uploaded SKU/location rows.";
  }
  $("modelUsedLabel").textContent="Model selected: "+labelModel(result.model);
  $("modelScore").textContent=result.backtest===null?"Chronological holdout score unavailable for the uploaded history.":"Portfolio holdout WAPE: "+(result.backtest*100).toFixed(1)+"% · higher accuracy is not guaranteed.";
  renderActions(result);
  const saved=JSON.stringify({date:planningDate,demand:result.dailyDemand,inventory:result.totalOnHand,model:result.model});
  localStorage.setItem("mydpyojana_last_run",saved);
  localStorage.setItem("mydpyojana_last_demand",String(result.dailyDemand));
  renderDataStatus();
}
function showToast(msg) {
  const el=$("toast"); el.textContent=msg; el.classList.add("show");
  clearTimeout(showToast.timer); showToast.timer=setTimeout(()=>el.classList.remove("show"),3600);
}
function setMessage(msg,kind="") {
  const el=$("validationMessage"); el.textContent=msg; el.className="validation-message"+(kind?" "+kind:"");
}
function readUpload(file,type) {
  if(!file)return;
  if(!file.name.toLowerCase().endsWith(".csv")) { showToast("Please use the matching CSV template."); return; }
  if(file.size>8*1024*1024){showToast("Each CSV must be 8 MB or smaller.");return;}
  const reader=new FileReader();
  reader.onload=()=>{
    try {
      const parsed=parseCSV(String(reader.result||""));
      const rows=validateCSV(type,parsed);
      if(state.pendingValidated) {
        state.pending={};
        state.pendingValidated=false;
        ["hda","inventory","finance"].filter(k=>k!==type).forEach(k=>$(k+"Status").textContent="Upload again for the refreshed report set");
      }
      state.pending[type]=rows;
      $(type+"Status").textContent=file.name+" · "+rows.length+" rows ready";
      $(type+"Status").classList.remove("error-text");
      setMessage(type.toUpperCase()+" CSV structure accepted. Upload all three reports, then validate the set.","success");
    } catch(e) {
      $(type+"Status").textContent="Upload rejected · template mismatch";
      $(type+"Status").classList.add("error-text");
      setMessage(e.message,"error");
    }
  };
  reader.onerror=()=>setMessage("Could not read that file. Please try the CSV template again.","error");
  reader.readAsText(file);
}
function validateAndRefresh() {
  const files=["hda","inventory","finance"];
  if(files.some(k=>!state.pending[k])) {
    setMessage("All three CSV reports are required. Use the matching template for each.","error"); return;
  }
  const hdaKeys=new Set(state.pending.hda.map(r=>String(r.sku_id).trim()+"|"+String(r.location_id).trim()));
  const invKeys=new Set(state.pending.inventory.map(r=>String(r.sku_id).trim()+"|"+String(r.location_id).trim()));
  const unmatched=Array.from(hdaKeys).filter(k=>!invKeys.has(k));
  if(unmatched.length) {
    setMessage("Inventory report is missing "+unmatched.length+" SKU/location key(s) found in HDA. Align identifiers and upload again.","error"); return;
  }
  const fin=state.pending.finance[0];
  if(!fin||parseNumber(fin.working_capital_limit)<0||parseNumber(fin.procurement_budget)<0) {
    setMessage("Financial constraints CSV needs working_capital_limit and procurement_budget.","error"); return;
  }
  state.hda=state.pending.hda;
  state.inventory=state.pending.inventory;
  state.finance=state.pending.finance;
  state.demo=false;
  state.pendingValidated=true;
  setMessage("All three reports validated. Forecast refreshed from uploaded CSVs.","success");
  updateDashboard();
  showToast("MyDpYojana plan refreshed.");
}
async function explainWithAI() {
  const result=state.lastCalc;
  if(!result){showToast("Load or validate planning data first.");return;}
  const btn=$("aiBriefBtn"); btn.disabled=true; btn.textContent="Preparing brief…";
  const out=$("aiOutput"); out.hidden=false; out.textContent="Building a concise explanation from the calculated plan…";
  const payload={
    date:result.planningDate, model:labelModel(result.model), horizon:horizonNames[result.horizon],
    demandUnits:Math.round(result.totalDemand), dailyDemandUnits:Math.round(result.dailyDemand),
    onHandUnits:Math.round(result.totalOnHand), currentSafetyStockUnits:Math.round(result.totalSafety),
    recommendedSafetyStockUnits:Math.round(result.totalRecommended), leadTimeDays:Math.round(result.totalLead),
    safetyBreachDate:result.earliestSafety, stockoutDate:result.earliestZero,
    scenario:result.scenario, budgetAffordable:result.affordable,
    workingCapitalLimit:Math.round(result.availableCapital)
  };
  try {
    const response=await fetch("/api/planner-brief",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    if(!response.ok) throw new Error("AI Gateway unavailable ("+response.status+").");
    const data=await response.json();
    out.textContent=data.brief||"No AI brief returned.";
  } catch(e) {
    out.textContent=localBrief(result)+"\n\nThis direct-upload edition uses the built-in explanation. AI Gateway requires the bundled Netlify Function in a build-enabled deployment.";
  } finally {
    btn.disabled=false; btn.innerHTML="<span>✦</span> Explain with AI";
  }
}
function localBrief(r) {
  const parts=[];
  parts.push("Demand: "+formatUnits(r.totalDemand)+" for "+horizonNames[r.horizon].toLowerCase()+" ("+formatUnits(r.dailyDemand)+" daily average).");
  if(r.earliestZero) parts.push("Projected stockout: "+displayDate(r.earliestZero)+". Prioritize a dated replenishment plan.");
  else if(r.earliestSafety) parts.push("Safety-stock threshold risk: projected "+displayDate(r.earliestSafety)+". Confirm inbound dates and review an order or transfer.");
  else parts.push("No safety-stock breach appears in the current projection.");
  parts.push("Recommended buffer: "+formatUnits(r.totalRecommended)+" at "+r.serviceLevel+"% service level.");
  parts.push(r.affordable?"The estimated action fits the uploaded financial guardrail.":"Review the working-capital limit before selecting a replenishment action.");
  return parts.join(" ");
}
function enableReminder() {
  const toggle=$("reminderToggle");
  if(!toggle.checked){localStorage.setItem("mydpyojana_reminder","off");clearTimeout(reminderTimer);showToast("Daily reminder turned off.");return;}
  if(!("Notification" in window)){toggle.checked=false;showToast("This browser does not support notifications.");return;}
  Notification.requestPermission().then(permission=>{
    if(permission!=="granted"){toggle.checked=false;localStorage.setItem("mydpyojana_reminder","off");showToast("Allow notifications in your browser to enable the reminder.");return;}
    localStorage.setItem("mydpyojana_reminder","on");
    showToast("9:30 AM reminder enabled while this app is open.");
    scheduleReminder();
  });
}
let reminderTimer=null;
function scheduleReminder() {
  clearTimeout(reminderTimer);
  if(localStorage.getItem("mydpyojana_reminder")!=="on"||Notification.permission!=="granted")return;
  const now=new Date(), next=new Date(now);
  next.setHours(9,30,0,0);
  if(next<=now)next.setDate(next.getDate()+1);
  const wait=next.getTime()-now.getTime();
  reminderTimer=setTimeout(()=>{
    try { new Notification("MyDpYojana daily brief",{body:"Your demand and safety-stock planning brief is ready.",icon:"favicon.svg"}); } catch(e) {}
    scheduleReminder();
  },Math.min(wait,2147480000));
}
function setupAuth() {
  $("signInBtn").addEventListener("click",()=>$("authDialog").showModal());
  $("closeAuth").addEventListener("click",()=>$("authDialog").close());
  $("continueDemo").addEventListener("click",()=>$("authDialog").close());
  $("googleLogin").addEventListener("click",()=>{
    if(window.netlifyIdentity && typeof window.netlifyIdentity.open==="function") window.netlifyIdentity.open("login");
    else showToast("Google sign-in is optional; continue in the public demo.");
  });
  $("sendOtp").addEventListener("click",()=>{
    const phone=$("phoneInput").value.replace(/\D/g,"");
    if(phone.length!==10){showToast("Enter a valid 10-digit mobile number.");return;}
    showToast("Phone OTP needs an SMS provider. Demo access stays open.");
  });
  if(window.netlifyIdentity && typeof window.netlifyIdentity.on==="function"){
    window.netlifyIdentity.on("init",user=>{
      if(user) { $("signInBtn").textContent="Signed in"; $("authDialog").close(); }
    });
  }
}
function bindEvents() {
  document.querySelectorAll("input[data-upload]").forEach(input=>input.addEventListener("change",e=>readUpload(e.target.files[0],e.target.dataset.upload)));
  $("validateBtn").addEventListener("click",validateAndRefresh);
  $("demoBtn").addEventListener("click",setDemo);
  ["planningDate","forecastModel","forecastHorizon","scenarioSelect","serviceLevel"].forEach(id=>$(id).addEventListener("change",updateDashboard));
  $("applySafety").addEventListener("click",()=>{
    if(!state.lastCalc)return;
    const recommendedByKey=new Map(state.lastCalc.groups.map(g=>[g.key,g.recommendedSafety]));
    state.inventory=state.inventory.map(r=>{
      const key=String(r.sku_id).trim()+"|"+String(r.location_id).trim();
      return recommendedByKey.has(key)?{...r,safety_stock_units:String(recommendedByKey.get(key))}:r;
    });
    state.appliedSafety=state.lastCalc.totalRecommended;
    updateDashboard();
    showToast("Recommended safety stock applied to the current browser session.");
  });
  $("aiBriefBtn").addEventListener("click",explainWithAI);
  $("reminderToggle").addEventListener("change",enableReminder);
  setupAuth();
}
function init() {
  $("planningDate").value=localISO(new Date());
  const now=new Date();
  $("todayLabel").textContent=new Intl.DateTimeFormat("en-IN",{weekday:"long",day:"numeric",month:"long"}).format(now).toUpperCase()+" · DAILY DEMAND BRIEF";
  $("reminderToggle").checked=localStorage.getItem("mydpyojana_reminder")==="on";
  bindEvents();
  setDemo();
  scheduleReminder();
  if("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(()=>{});
}
init();
