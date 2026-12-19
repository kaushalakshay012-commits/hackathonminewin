MYDPYOJANA v3 — LIGHT INTERFACE — NETLIFY STATIC DEMO
================================
This is a self-contained browser-local prototype. It is ready to host as a demo, NOT ready for confidential company data, verified identities, shared production projects, or paid service.

UPLOAD
1. Extract the outer distribution ZIP.
2. Extract the inner Netlify deployment ZIP. Ensure index.html is at the extracted root.
3. Open https://app.netlify.com/drop and drag the extracted website folder into manual deployment, or use ZIP upload if available.
4. Open the resulting HTTPS site and select Open workspace.

TRY THE LOCAL DEMO
- Leave display name blank (Demo planner) to view that planner's tickets.
- Sign out, then enter Demo owner to simulate the owner. Jane Support and Alex Support simulate support members.
- New demo identities can create their own project, or request access to an existing demo project. Sign out and switch to the appropriate demo owner identity to approve.
- The assigned membership role is read-only. Owners/admins can manage authorized members and access requests locally; only owners can appoint admins.
- Owners/admins can enable the local premium preview without payment. Other approved users see premium features within their permitted scope.
- All identities are fictional names, not verified sessions. Anyone with browser access can choose a fictional identity or inspect/edit localStorage. Do not treat local membership or entitlement logic as real security.

V3 INTERFACE
- White and soft blue palette, readable text and subtle borders.
- Compact seven-column ticket register with Show all columns to reveal all thirteen columns.
- One visible New ticket action; CSV tools grouped in a dropdown menu.
- Six essential fields initially visible, with expandable planning and system sections. All 41 fields remain available according to the assigned role.
- Simplified responsive navigation, login and project screens.
- Premium management is also available in Settings for administrators on mobile.

V2 FUNCTIONAL FIXES RETAINED
- Full 37-field planning-context CSV template; 45-column premium export includes workflow/record metadata.
- Import validates real dates, required fields, dropdown values, quote syntax, duplicate headers, column widths, and size/row limits.
- Duplicate imports are skipped; mixed rows produce downloadable error details. Bulk import rolls back if the storage adapter rejects the write.
- CSV imports intentionally create NEW Open tickets; previous creator/id/status/assignee/root-cause/resolution metadata is not restored. Use native backend migration for historical workflow restoration.
- CSV is Excel-compatible, not native XLSX. Leading-zero SKU values remain text in the application; configure Excel's import data type as Text. Formula-like text is escaped on export. Re-import recognizes that escape convention.
- Project members and simulated access requests, roles fixed to approved membership, support restricted to assigned/own tickets, guarded edits/assignments, unassign active work when support removed.
- 50-row register pagination; filters and exports apply to all matched records, not just the current page.
- Dashboard charts show all occupied areas; overdue panel displays the 20 earliest overdue tickets, while KPI includes all overdue records.
- Storage failure warning, HTML escaping, additional security headers, owner/admin-only premium preview, closed-resolution knowledge-base approval, guarded calendar configuration.

IMPORTANT LIMITATIONS
Data lives in browser localStorage. It is not cloud-synced, multi-user safe, or secure against browser users. Browser quota may limit data; simulated stress fixtures do not prove a browser can persist that volume. No real Google login, OTP, server-side authorization, attachment storage, notification delivery, billing, native Excel XLSX, or production SLA automation is connected. The due-date dashboard uses calendar dates only. No price or live subscription is configured.
The separate 369-line production prompt is the scope for full implementation; deploying this static archive does not implement those requirements. Before a public enterprise/Google Play launch, implement and verify a production backend, authentication, server-side permissions, entitlement billing, privacy and data governance. Full browser and mobile visual testing was blocked in the current environment.
