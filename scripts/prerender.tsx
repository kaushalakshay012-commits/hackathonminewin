import React from "react";
import { renderToString } from "react-dom/server";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import App from "../src/App";
import { demoDataset } from "../src/data/demoDataset";
import { templates } from "../src/security/csvGuard";
import { defaultParams } from "../src/engine/types";
import { localDate } from "../src/utils/formatters";
import { createSession } from "../src/workers/session";
const date = localDate(),
  demo = demoDataset(date),
  dir = "dist/templates";
await mkdir(dir, { recursive: true });
for (const [k, csv] of Object.entries(templates(demo)))
  await writeFile(dir + "/" + k + ".csv", csv);
const initial = await createSession()({
  op: "demo",
  params: defaultParams(date),
});
const html = await readFile("dist/index.html", "utf8");
await writeFile(
  "dist/index.html",
  html.replace("<!--initial-plan-->", () =>
    renderToString(<App initial={initial} staticPreview />),
  ),
);
