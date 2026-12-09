import OpenAI from "openai";
import { assertNoRawRows } from "../../src/security/aiPrivacyGuard";
const reply = (status: number, body: object) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export default async function handler(req: Request) {
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return reply(403, { error: "Invalid request origin." });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply(415, { error: "Expected JSON." });
  const reader = req.body?.getReader();
  if (!reader) return reply(400, { error: "Missing metrics." });
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 4096) {
        await reader.cancel();
        return reply(413, { error: "Summary too large." });
      }
      chunks.push(value);
    }
  } catch {
    return reply(400, { error: "Unreadable body." });
  }
  let summary: unknown;
  try {
    summary = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    assertNoRawRows(summary);
  } catch {
    return reply(400, {
      error: "Only approved aggregate metrics are accepted.",
    });
  }
  if (!process.env.OPENAI_BASE_URL || !process.env.OPENAI_API_KEY)
    return reply(503, { error: "Gateway unavailable." });
  try {
    const client = new OpenAI({ timeout: 12500, maxRetries: 0 });
    const output = await client.chat.completions.create({
      model: process.env.PLANNER_MODEL || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Explain this daily demand plan in two short sentences. Use only supplied totals and their units. Money fields share a currency that is unspecified. Never infer SKU names, dates or financial approval. Distinguish buffer breaches from stockouts.",
        },
        { role: "user", content: JSON.stringify(summary) },
      ],
      max_completion_tokens: 180,
    });
    const brief = output.choices[0]?.message.content?.trim().slice(0, 1200);
    return brief
      ? reply(200, { brief })
      : reply(502, { error: "No brief returned." });
  } catch {
    return reply(502, { error: "Gateway unavailable." });
  }
}
export const config = {
  rateLimit: {
    action: "rate_limit",
    aggregateBy: ["ip"],
    windowSize: 60,
    windowLimit: 12,
  },
};
