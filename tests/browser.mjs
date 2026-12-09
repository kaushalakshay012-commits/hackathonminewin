import { chromium } from "playwright-core";
import binary from "@sparticuz/chromium";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const dir = path.resolve(process.env.SITE_UNDER_TEST || "dist"),
  results = {
    browser: "",
    widths: [],
    flows: [],
    workerColdMs: [],
    uploadMs: [],
    errors: [],
  };
const productionHeaders = Object.fromEntries(
  (await fs.readFile(dir + "/_headers", "utf8"))
    .split("/assets/*")[0]
    .split("\n")
    .filter((s) => s.startsWith("  "))
    .map((s) => {
      const i = s.indexOf(":");
      return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
    }),
);
const mime = {
  ".html": "text/html",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".css": "text/css",
  ".csv": "text/csv",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
};
const posts = [];
const server = http.createServer(async (req, res) => {
  const name = new URL(req.url, "http://localhost").pathname;
  if (req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    posts.push({ name, body });
    res.writeHead(503, { "content-type": "application/json" });
    res.end('{"error":"offline fixture"}');
    return;
  }
  const filename = path.join(dir, name === "/" ? "index.html" : name);
  try {
    const bytes = await fs.readFile(filename);
    res.writeHead(200, {
      ...productionHeaders,
      "Content-Type": mime[path.extname(filename)] || "text/plain",
    });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (await binary.executablePath()),
  args: binary.args.filter((a) => a !== "--single-process"),
  headless: true,
});
results.browser = browser.version();
try {
  const context = await browser.newContext({
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => results.errors.push(err.message));
  await page.addInitScript(() => {
    window.layoutTotal = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        if (!e.hadRecentInput) window.layoutTotal += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  async function ready() {
    await page.waitForFunction(
      () => document.documentElement.dataset.plannerReady === "yes",
    );
    await page
      .locator(".status-line")
      .filter({ hasNotText: "Recalculating" })
      .waitFor();
  }
  for (const width of [320, 360, 375, 390, 412, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    await ready();
    await page.waitForTimeout(250);
    if (process.env.QA_SCREENSHOTS && [390, 1280].includes(width))
      await page.screenshot({ path: "/tmp/mydp-qa-" + width + ".png" });
    const info = await page.evaluate(() => {
      const el = document.querySelector(".signin"),
        range = document.createRange();
      range.selectNodeContents(el);
      const rect = el.getBoundingClientRect(),
        brand = document.querySelector(".wordmark").getBoundingClientRect();
      return {
        width: innerWidth,
        scroll: document.documentElement.scrollWidth,
        lines: range.getClientRects().length,
        clusterGap: rect.left - brand.right,
        cls: window.layoutTotal,
        cold: parseFloat(
          document.querySelector("[data-testid=speed]").textContent,
        ),
        demand: document.querySelector("[data-testid=demand]").textContent,
        actions: document.querySelectorAll(".decisions tbody tr").length,
      };
    });
    assert.equal(info.width, info.scroll);
    assert.equal(info.lines, 1);
    assert(info.clusterGap >= 0);
    assert(info.actions === 6 && parseInt(info.demand) > 0);
    assert.equal(info.cls, 0);
    results.widths.push({ width, cls: info.cls, signInLines: info.lines });
    results.workerColdMs.push(info.cold);
  }
  results.flows.push(
    "seven viewport widths, populated first load, six decisions, zero measured initial CLS",
  );
  async function change(label, value) {
    await page.getByLabel(label, { exact: true }).selectOption(value);
    await page.waitForFunction(
      () =>
        !document
          .querySelector(".status-line")
          .textContent.includes("Recalculating"),
    );
    await page.waitForTimeout(40);
  }
  const kpi = () => page.getByTestId("demand").innerText();
  await change("Forecast horizon", "1");
  const today = await kpi();
  await change("Forecast horizon", "30");
  assert.notEqual(await kpi(), today);
  assert.equal(
    await page.locator("svg.plot").getAttribute("aria-valuemax"),
    "30",
  );
  for (const s of ["surge", "delay", "crunch", "compound", "baseline"])
    await change("What-if scenario", s);
  await change("Target service level", "99");
  const rec = await page.getByTestId("recommended").innerText();
  await page.getByRole("button", { name: "Apply buffer" }).click();
  await page.waitForFunction(
    (v) => document.querySelector("[data-testid=current]").textContent === v,
    rec,
  );
  results.flows.push(
    "horizons, all five scenarios, service-level preview and committed buffer",
  );
  await page.getByRole("button", { name: "SKU-06", exact: true }).click();
  const chart = page.locator("svg.plot");
  await chart.focus();
  await chart.press("ArrowRight");
  assert(
    (await page.locator(".hover-info").innerText()).includes("Ending on-hand"),
  );
  await page.getByText("View holdout leaderboard", { exact: true }).click();
  await page
    .getByLabel("SKU/location", { exact: true })
    .selectOption({ index: 5 });
  assert(
    (
      await page
        .getByLabel("SKU/location", { exact: true })
        .locator("..")
        .locator("..")
        .innerText()
    ).includes("Croston SBA"),
  );
  results.flows.push(
    "SKU filtering, keyboard chart tooltip, intermittent SKU leaderboard",
  );
  await page.getByRole("button", { name: "Workspace profile" }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Return to planner" }).click();
  const down = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export plan CSV" }).click();
  assert((await down).suggestedFilename().endsWith(".csv"));
  results.flows.push("profile, sign-in dialog, CSV export");
  const reportNames = {
    hda: "HDA demand history CSV",
    inventory: "Inventory snapshots CSV",
    finance: "Financial guardrail CSV",
  };
  const mrp = (await fs.readFile(dir + "/templates/inventory.csv", "utf8"))
    .split("\n")[1]
    .split(",")[11]
    .replaceAll('"', "");
  await page.getByLabel("Planning date (MRP)", { exact: true }).fill(mrp);
  for (const [k, label] of Object.entries(reportNames))
    await page
      .getByLabel(label, { exact: true })
      .setInputFiles(dir + "/templates/" + k + ".csv");
  await page
    .getByRole("button", { name: "Validate files & refresh forecast" })
    .click();
  await page
    .getByText("All three reports passed validation. Your plan is ready.")
    .waitFor();
  assert(
    (await page.locator(".workspace").first().innerText())
      .toLowerCase()
      .includes("custom"),
  );
  results.uploadMs.push(
    parseFloat(await page.getByTestId("speed").innerText()),
  );
  assert.equal(posts.length, 0);
  await page.getByLabel(reportNames.hda, { exact: true }).setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("date,wrong\n2026-01-01,1"),
  });
  for (const k of ["inventory", "finance"])
    await page
      .getByLabel(reportNames[k], { exact: true })
      .setInputFiles(dir + "/templates/" + k + ".csv");
  await page
    .getByRole("button", { name: "Validate files & refresh forecast" })
    .click();
  await page.getByText(/Showing the last valid plan/).waitFor();
  results.flows.push(
    "all three real CSV files, transactional rejection, no report-upload POST",
  );
  await page.getByRole("button", { name: "Explain with AI" }).click();
  await page.getByText(/Local calculation ·/).waitFor();
  await page.getByText("Privacy audit · view exact JSON").click();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].name, "/.netlify/functions/planner-brief");
  assert.deepEqual(
    JSON.parse(await page.locator("pre").innerText()),
    JSON.parse(posts[0].body),
  );
  assert(
    Object.values(JSON.parse(posts[0].body)).every(
      (x) => typeof x === "number",
    ),
  );
  results.flows.push(
    "aggregate-only POST, exact audit JSON, honest offline fallback",
  );
  await page.getByRole("button", { name: "Restore demo data" }).click();
  await page.waitForFunction(() =>
    document
      .querySelector(".workspace")
      .textContent.toLowerCase()
      .includes("demo"),
  );
  assert.equal(
    await page.getByLabel("Forecast model", { exact: true }).inputValue(),
    "auto",
  );
  assert.equal(
    await page.getByLabel("Target service level", { exact: true }).inputValue(),
    "95",
  );
  results.flows.push("restore default demo and controls");
  const workerFile = (await fs.readdir(dir + "/assets")).find((x) =>
    x.startsWith("planning.worker-"),
  );
  const skuRows = Array.from({ length: 100000 }, (_, i) => {
    const group = i % 6,
      offset = Math.floor(i / 6) + 1;
    const d = new Date(Date.parse(mrp + "T00:00:00Z") - offset * 86400000)
      .toISOString()
      .slice(0, 10);
    return [
      d,
      "SKU-0" + (group + 1),
      ["Pune", "Bengaluru", "Mumbai", "Pune", "Nashik", "Nashik"][group],
      (i * 83) % 111,
    ].join(",");
  });
  const largeFiles = {
    hda: "date,sku_id,location_id,demand_qty\n" + skuRows.join("\n"),
    inventory: await fs.readFile(dir + "/templates/inventory.csv", "utf8"),
    finance: await fs.readFile(dir + "/templates/finance.csv", "utf8"),
  };
  const timings = await page.evaluate(
    async ({ workerFile, largeFiles, mrp }) => {
      const w = new Worker("/assets/" + workerFile, { type: "module" });
      const params = {
        date: mrp,
        horizon: 7,
        model: "auto",
        scenario: "baseline",
        service: "95",
      };
      let n = 0;
      const send = (job) =>
        new Promise((resolve, reject) => {
          w.onmessage = (e) =>
            e.data.error
              ? reject(Error(e.data.error))
              : resolve(e.data.value.ms);
          w.onerror = (e) => reject(Error(e.message));
          w.postMessage({ id: ++n, job });
        });
      const files = Object.fromEntries(
        Object.entries(largeFiles).map(([k, v]) => [
          k,
          new File([v], k + ".csv"),
        ]),
      );
      const ingestion = await send({ op: "upload", files, params });
      const refit = await send({ op: "recalculate", params });
      const warm = await send({
        op: "plan",
        params: { ...params, scenario: "compound", service: "99" },
      });
      w.terminate();
      return {
        rows: 100000,
        skuGroups: 6,
        importAndFirstPlanMs: ingestion,
        fullRefitAfterImportMs: refit,
        subsequentPlanMs: warm,
      };
    },
    { workerFile, largeFiles, mrp },
  );
  results.largeCsv = timings;
  assert.deepEqual(results.errors, []);
  await fs.mkdir("qa", { recursive: true });
  await fs.writeFile("qa/browser.json", JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  server.close();
}
