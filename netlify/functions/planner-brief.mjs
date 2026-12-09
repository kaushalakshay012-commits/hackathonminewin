import OpenAI from "openai";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

export default async (request) => {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let metrics;
  try { metrics = await request.json(); }
  catch { return json({ error: "Invalid JSON request." }, 400); }
  const allowed = [
    "date", "model", "horizon", "demandUnits", "dailyDemandUnits", "onHandUnits",
    "currentSafetyStockUnits", "recommendedSafetyStockUnits", "leadTimeDays",
    "safetyBreachDate", "stockoutDate", "scenario", "budgetAffordable", "workingCapitalLimit"
  ];
  const safe = {};
  for (const key of allowed) safe[key] = metrics[key];
  if (!process.env.OPENAI_BASE_URL) {
    return json({ error: "Netlify AI Gateway becomes available after the first production deploy." }, 503);
  }
  try {
    const client = new OpenAI();
    const response = await client.responses.create({
      model: "gpt-6-luna",
      reasoning: { effort: "none" },
      input: [{
        role: "user",
        content: "Write a concise planner-facing daily demand brief in 3 short bullets. Use only these computed metrics; do not invent quantities or claim certainty. Explain demand, safety-stock risk, and one feasible next action. If a stockout date exists, distinguish it from a safety-stock breach. If the budget flag is false, respect the working-capital guardrail. Data: " + JSON.stringify(safe)
      }]
    });
    const brief = String(response.output_text || "").trim();
    return json({ brief, model: response.model || "gpt-6-luna" });
  } catch (error) {
    return json({ error: "AI brief could not be generated.", detail: String(error).slice(0, 400) }, 502);
  }
};

export const config = { path: "/api/planner-brief" };
