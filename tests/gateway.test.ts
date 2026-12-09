import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import handler from "../netlify/functions/planner-brief.mts";
test("bundled SDK pathway sends exactly the approved numerical summary to a local provider fixture", async () => {
  let received: Record<string, any> = {};
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    received = JSON.parse(raw);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "local-qa",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "Local provider fixture." },
            finish_reason: "stop",
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = process.env.OPENAI_BASE_URL,
    oldKey = process.env.OPENAI_API_KEY;
  try {
    process.env.OPENAI_BASE_URL =
      "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/v1";
    process.env.OPENAI_API_KEY = "local-fixture";
    const summary = {
      horizonDays: 7,
      skuCount: 6,
      forecastUnits: 100,
      inventoryUnits: 80,
      safetyUnits: 20,
      approvedSpend: 200,
      netBudget: 500,
      deferredUnits: 0,
      breachingGroups: 1,
    };
    const endpoint = "https://planner.example/.netlify/functions/planner-brief";
    const res = await handler(
      new Request(endpoint, {
        method: "POST",
        headers: {
          origin: new URL(endpoint).origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(summary),
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { brief: "Local provider fixture." });
    assert.deepEqual(JSON.parse(received.messages[1].content), summary);
  } finally {
    if (base === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = base;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = oldKey;
    server.close();
  }
});
