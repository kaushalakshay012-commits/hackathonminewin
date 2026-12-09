# MyDpYojana v2.0 release verification

20 tests passed after rebuilding the clean source from its lockfile. The separate prebuilt upload also built in a fresh folder without dependency installation. The browser tests served those extracted assets over HTTP with the supplied content security policy.

| Chromium 143.0.7499.0 · six SKU/location groups | Measured time |
| --- | --- |
| Demo worker computation on seven fresh loads | 14–20.4 ms |
| Upload of the three demo templates and first plan | 17.8 ms |
| 100,000 long-format demand rows, file parsing, validation and first plan | 467.0 ms |
| Full tournament refit and new plan after loading those rows | 3.2 ms |
| Subsequent compound-scenario calculation with retained model fits | 0.2 ms |

The model window is the latest 365 eligible days per SKU. Timings exclude page load, worker startup, message delivery and paint. The 100,000-row import exceeded 50 ms. All seven tested widths (320, 360, 375, 390, 412, 768 and 1280 CSS pixels) showed initial CLS of 0.00, single-line sign-in text and no horizontal page overflow. These are local headless measurements.

The network capture recorded zero POST requests during file ingestion. The explicit AI action sent precisely the nine numeric aggregates shown in the audit. A local provider fixture exercised the server-side SDK success path. The offline browser path displayed the local calculation. Live Google login, live Netlify AI responses, SMS OTP and closed-browser push delivery were outside the verified flows. SMS OTP and closed-browser push are not supplied by this release.

Deploy mode matters for the competition. The dashboard works as static output. A Netlify build that registers the included function, with AI Gateway enabled, is required for a hosted AI brief. No production account changes or competition submissions were made.
