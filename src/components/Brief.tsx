import { useState } from "react";
import type { Plan } from "../engine/planner";
import {
  buildSanitizedAISummary,
  assertNoRawRows,
} from "../security/aiPrivacyGuard";
import { money, pluralize, units } from "../utils/formatters";
export function Brief({ plan }: { plan: Plan }) {
  const [sent, setSent] = useState<string | null>(null),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false);
  const summary = buildSanitizedAISummary(plan);
  async function explain() {
    setBusy(true);
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 16000);
    try {
      assertNoRawRows(summary);
      const json = JSON.stringify(summary);
      setSent(json);
      const res = await fetch("/.netlify/functions/planner-brief", {
        method: "POST",
        redirect: "error",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: json,
        signal: controller.signal,
      });
      if (
        !res.ok ||
        !res.headers.get("content-type")?.includes("application/json")
      )
        throw Error();
      const result = await res.json();
      if (typeof result.brief !== "string" || !result.brief.trim())
        throw Error();
      setText("AI Gateway · " + result.brief);
    } catch {
      setText(
        "Local calculation · " +
          pluralize(
            summary.breachingGroups,
            "SKU/location falls",
            "SKU/locations fall",
          ) +
          " below the buffer. The plan approves " +
          money(summary.approvedSpend, plan.currency) +
          " and defers " +
          units(summary.deferredUnits) +
          " units. The AI service is unavailable for this deployment.",
      );
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return (
    <section className="card">
      <div className="eyebrow">Planning brief</div>
      <h2>Explain this plan</h2>
      <p>
        Share nine portfolio totals with the AI service. Report rows and SKU
        names stay in this browser.
      </p>
      <button className="secondary" disabled={busy} onClick={explain}>
        {busy ? "Requesting brief…" : "Explain with AI"}
      </button>
      {text && <p role="status">{text}</p>}
      <details>
        <summary>Privacy audit · view exact JSON</summary>
        <p>
          {sent
            ? "Request body sent to the site endpoint"
            : "Request preview · no request sent"}{" "}
          · 0 raw CSV rows transmitted
        </p>
        <pre>{JSON.stringify(sent ? JSON.parse(sent) : summary, null, 2)}</pre>
      </details>
    </section>
  );
}
