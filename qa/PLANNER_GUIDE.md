# MyDPYojana v9 — planner's guide

## 1. My Day
Open a project and see its authorized active ticket queue, overdue work, items due within seven days, critical tickets and tickets awaiting confirmation. Click a metric to filter the ticket register. Quick templates preselect fields. Type a title, describe the issue and choose an area. Type, environment and priority have sensible editable defaults. Additional demand planning fields are optional. The monthly checklist is personal, stored per signed-in project member and cycle month. The app records the last open project for each local profile and returns to it when access is still approved.

## 2. Tickets
14 quick templates cover forecasting, history, overrides, integration, launches, PIPO, realignment, reports, access, performance, and system-specific Kinaxis/SAP IBP/o9/Excel issues (as appropriate to the selected project). Related issue suggestions use deterministic title/area/SKU similarity against visible tickets and published knowledge. They are suggestions, not AI diagnosis or automatic duplicates. Existing roles, assignments, comments, audit trails and approval rules remain.

### Excel bulk edits
1. Filter to at most 100 editable tickets in the register.
2. Expand Bulk edit tickets in Excel and export the update sheet as CSV.
3. Open the CSV in Excel. Keep ticket_key and version unchanged; preserve text-format SKU values, including leading zeros. Edit planning fields or remove unchanged field columns. Save as UTF-8 CSV.
4. Import updates and confirm. Included blank optional cells are cleared. Omitted columns stay unchanged. If any row is unauthorized, invalid, duplicated or stale, the entire batch is rejected. Re-export on a version conflict.
5. Workflow (assignment, closure, status, root-cause publication) remains separately controlled. Duplicate-free new-ticket CSV import continues to work.

## 3. Planning Tools
**Forecast diagnostics:** Download template or try sample, then upload Excel-exported CSV or paste CSV. The required headers are sku, period, actual, forecast. Optional columns include region, unit. Use one consistent unit and time grain. Use ISO periods YYYY-MM or YYYY-MM-DD. The parser accepts comma-delimited quoted values and UTF-8 files up to 2 MB / 10,000 rows. Avoid thousands separators in numeric values. Missing, invalid, negative and duplicate records are flagged and excluded from accuracy metrics as appropriate; a zero is a valid value. WMAPE = sum absolute forecast error / sum absolute actual × 100. Signed forecast bias = sum(forecast−actual) / sum absolute actual × 100. Accuracy = 100 − WMAPE (can be negative). Percentage metrics are undefined when comparable actual volume sums to zero. Demand spikes/drops compare consecutive observed records of the same SKU and region, not necessarily consecutive calendar buckets. Thresholds are adjustable. Export exception rows or create a prefilled ticket after reviewing the exception. Raw forecast data stays in browser memory. A ticket is saved only when you submit its form.

**Business impact:** Enter planned and observed or revised volume and a nonnegative unit value. Estimated exposure = absolute volume gap × unit value. This is not a calculation of actual lost sales, profit or margin. Create an issue with the estimate only if useful.

**NPI/PIPO:** Track authorized NPI, discontinuation, substitution and realignment tickets. Use the quick template and record old/new SKU, launch, phase-out and due dates. This is a ticket-based tracker, not an automatic product master-data transfer or forecast migration engine.

## 4. Calendar and Knowledge Base
Review project milestones, active ticket deadlines and product lifecycle dates. The knowledge base supports search across published resolutions, title, area and ticket ID. Analytics remain accessible from My Day and Tickets; no extra main navigation tab is necessary.

## 5. Profiles and storage
Profiles, projects, tickets, decisions, checklists and comments stay in the current browser for this site. Each project code works among profiles in that one browser. Admin approval controls which projects the app displays. Local storage is accessible to anyone with access to the underlying browser data.

Use a trusted, private device and keep sensitive information out. Closing a profile keeps its data. Clearing site data can erase all work in that browser. CSV export saves ticket information only. There is no automatic backup or cross-device synchronization.
