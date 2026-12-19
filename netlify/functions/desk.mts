// MyDPYojana service desk API: name + email sign-in, projects, membership approval,
// tickets, workflow, comments, milestones, CSV import/bulk update and the monthly planning checklist. Every permission rule is
// enforced here on the server; the browser only renders what it is allowed to see.
import type { Config } from "@netlify/functions";
import { getDatabase } from "@netlify/database";
import { createHash, randomBytes } from "node:crypto";
import catalog from "../../db/catalog.json" with { type: "json" };

type Q = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> };
type Field = [string, string, string, boolean?, string?];
const C = catalog.C as Record<string, string[]>;
const FIELDS = catalog.fields as unknown as Field[];
const COOKIE = "mdpy_session";
const SESSION_DAYS = 30;

class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
// Denials use 400 so local and edge static fallbacks never replace the message.
const deny = (m = "Project permission denied") => new ApiError(400, m);
const bad = (m: string) => new ApiError(400, m);

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body ?? null), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const uuidArg = (v: unknown, what = "id") => {
  if (!isUuid(v)) throw bad("Invalid " + what);
  return v.toLowerCase();
};
const newCode = () => randomBytes(16).toString("hex");

function readCookie(req: Request) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return "";
}
const sessionCookie = (token: string, maxAge: number) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

function validate(d: unknown) {
  if (!d || typeof d !== "object" || Array.isArray(d)) throw bad("Invalid ticket data");
  const input = d as Record<string, unknown>;
  const known = new Set(FIELDS.map((f) => f[0]));
  for (const k of Object.keys(input)) if (!known.has(k)) throw bad("Unknown ticket field: " + k);
  const out: Record<string, string> = {};
  for (const [k, label, kind, req] of FIELDS) {
    if (k in input && typeof input[k] !== "string") throw bad("Invalid field: " + k);
    const v = str(input[k]).trim();
    if (!v && req) throw bad("Required: " + label);
    const max = kind === "textarea" ? 4000 : k === "title" ? 180 : 500;
    if (v.length > max) throw bad("Field too long: " + label);
    if (v && kind === "select" && !C[k]?.includes(v)) throw bad("Invalid selection: " + label);
    if (v && kind === "date") {
      const dt = new Date(v + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(+dt) || dt.toISOString().slice(0, 10) !== v) throw bad("Invalid date: " + label);
    }
    out[k] = v;
  }
  return out;
}

const TICKET_SELECT = `select t.*, cu.name as creator_name, au.name as assignee_name
  from mdpy_tickets t join mdpy_users cu on cu.id=t.creator left join mdpy_users au on au.id=t.assignee`;
const ticketJson = (t: any) => ({
  key: t.id, id: "DP-" + t.no, data: t.data, status: t.status, root: t.root, resolution: t.resolution,
  assignee: t.assignee, creator: t.creator, creatorName: t.creator_name, assigneeName: t.assignee_name,
  created: t.created_at, updated: t.updated_at, closedAt: t.closed_at, published: t.published, version: t.version,
});
const canRead = (t: any, r: string, u: string) => ["Owner", "Admin"].includes(r) || t.creator === u || (r === "Support" && t.assignee === u);

async function roleFor(q: Q, p: string, u: string) {
  const { rows } = await q.query("select role from mdpy_members where project_id=$1 and user_id=$2", [p, u]);
  return rows[0]?.role as string | undefined;
}
async function requireRole(q: Q, p: unknown, u: string, roles: string[]) {
  if (!isUuid(p)) throw deny();
  const r = await roleFor(q, p.toLowerCase(), u);
  if (!r || !roles.includes(r)) throw deny();
  return r;
}
const ANY = ["Planner", "Support", "Admin", "Owner"];
const ADMINS = ["Owner", "Admin"];

async function readTicket(q: Q, p: string, key: unknown, lock = false) {
  if (!isUuid(key)) throw deny("Ticket permission denied");
  const { rows } = await q.query(
    "select * from mdpy_tickets where id=$1 and project_id=$2" + (lock ? " for update" : ""),
    [key.toLowerCase(), p],
  );
  return rows[0];
}
async function fullTicket(q: Q, id: string) {
  const { rows } = await q.query(TICKET_SELECT + " where t.id=$1", [id]);
  return ticketJson(rows[0]);
}

const CYCLE_TASKS = ["history", "master", "forecast", "exceptions", "events", "consensus", "publish", "archive"];
function cycleMonth(v: unknown) {
  const m = str(v);
  if (!/^\d{4}-\d{2}-01$/.test(m) || isNaN(+new Date(m + "T00:00:00Z")) || m < "2000-01-01" || m > "2100-12-01") throw bad("Invalid cycle month");
  return m;
}
const canEdit = (t: any, r: string, u: string) =>
  ADMINS.includes(r) || (r === "Support" && t.assignee === u) || (t.creator === u && ["Open", "Reopened"].includes(t.status));

const rpc: Record<string, (q: Q, u: string, a: any) => Promise<unknown>> = {
  async list_projects(q, u) {
    const { rows } = await q.query(
      "select p.id,p.name,p.app,m.role from mdpy_projects p join mdpy_members m on m.project_id=p.id where m.user_id=$1 order by p.name",
      [u],
    );
    return rows;
  },
  async create_project(q, u, a) {
    const name = str(a.p_name).trim();
    if (name.length < 1 || name.length > 100 || !C.app.includes(a.p_app)) throw bad("Invalid project");
    await q.query("select 1 from mdpy_users where id=$1 for update", [u]);
    const { rows } = await q.query("select count(*)::int n from mdpy_members where user_id=$1 and role='Owner'", [u]);
    if (rows[0].n >= 20) throw bad("Project limit reached");
    const p = await q.query("insert into mdpy_projects(name,app,join_code) values($1,$2,$3) returning id", [name, a.p_app, newCode()]);
    await q.query("insert into mdpy_members(project_id,user_id,role) values($1,$2,'Owner')", [p.rows[0].id, u]);
    return p.rows[0].id;
  },
  async request_access(q, u, a) {
    if (!["Planner", "Support", "Admin"].includes(a.p_role)) throw bad("Invalid role");
    await q.query("select 1 from mdpy_users where id=$1 for update", [u]);
    const { rows } = await q.query("select id from mdpy_projects where join_code=$1", [str(a.p_code).trim().toLowerCase()]);
    const p = rows[0]?.id;
    if (!p) throw bad("Invalid project access code");
    if (await roleFor(q, p, u)) throw bad("Already a member");
    const c = await q.query("select count(*)::int n from mdpy_requests where user_id=$1", [u]);
    if (c.rows[0].n >= 30) throw bad("Too many pending requests");
    await q.query(
      "insert into mdpy_requests(project_id,user_id,role) values($1,$2,$3) on conflict(project_id,user_id) do update set role=excluded.role",
      [p, u, a.p_role],
    );
    return null;
  },
  async project(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id);
    const admin = ADMINS.includes(r);
    const proj = (await q.query("select id,name,app,join_code from mdpy_projects where id=$1", [p])).rows[0];
    const members = admin
      ? (await q.query("select m.user_id id,u.name,u.email,m.role from mdpy_members m join mdpy_users u on u.id=m.user_id where m.project_id=$1 order by u.name,u.email", [p])).rows
      : [];
    const reqs = admin
      ? (await q.query("select q.user_id id,u.name,u.email,q.role from mdpy_requests q join mdpy_users u on u.id=q.user_id where q.project_id=$1 order by q.created_at", [p])).rows
      : [];
    const calendar = (await q.query("select id,title,to_char(due,'YYYY-MM-DD') due from mdpy_milestones where project_id=$1 order by due", [p])).rows;
    const knowledge = (await q.query(
      "select 'DP-'||no id,data->>'title' title,data->>'area' area,resolution from mdpy_tickets where project_id=$1 and published and status='Closed' order by closed_at desc",
      [p],
    )).rows;
    return {
      id: proj.id, name: proj.name, app: proj.app, role: r,
      joinCode: admin ? proj.join_code : null,
      members: members.map((m) => ({ ...m, name: m.email ? `${m.name} (${m.email})` : m.name })),
      requests: reqs.map((m) => ({ ...m, name: `${m.name} (${m.email})` })),
      calendar, knowledge,
    };
  },
  async tickets(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const off = Number(a.p_offset ?? 0), lim = Number(a.p_limit ?? 100);
    if (!Number.isInteger(off) || off < 0 || !Number.isInteger(lim) || lim < 1 || lim > 200) throw bad("Invalid pagination");
    const p = uuidArg(a.p_id);
    const scope = ADMINS.includes(r) ? "" : r === "Support" ? " and (t.creator=$2 or t.assignee=$2)" : " and t.creator=$2";
    const params: unknown[] = [p];
    if (scope) params.push(u);
    params.push(lim, off);
    const n = params.length;
    const { rows } = await q.query(
      TICKET_SELECT + ` where t.project_id=$1${scope} order by t.created_at desc, t.id limit $${n - 1} offset $${n}`,
      params,
    );
    return rows.map(ticketJson);
  },
  async ticket_events(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const t = await readTicket(q, uuidArg(a.p_id), a.p_ticket);
    if (!t || !canRead(t, r, u)) throw deny("Ticket permission denied");
    const { rows } = await q.query(
      "select e.kind,e.body,a.name actor,e.created_at date from mdpy_events e join mdpy_users a on a.id=e.actor where e.ticket_id=$1 order by e.id",
      [t.id],
    );
    return rows;
  },
  async save_ticket(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id);
    const d = validate(a.p_data);
    if (a.p_ticket == null) {
      const n = (await q.query("update mdpy_projects set seq=seq+1 where id=$1 returning seq", [p])).rows[0].seq;
      const t = (await q.query("insert into mdpy_tickets(project_id,no,creator,data) values($1,$2,$3,$4) returning id", [p, n, u, d])).rows[0];
      await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'History','Ticket created')", [t.id, u]);
      return fullTicket(q, t.id);
    }
    const t = await readTicket(q, p, a.p_ticket, true);
    if (!t || !canEdit(t, r, u)) throw deny("Ticket edit denied");
    if (a.p_version !== t.version) throw new ApiError(409, "Ticket changed. Refresh and retry.");
    await q.query("update mdpy_tickets set data=$2,version=version+1,updated_at=now(),published=false where id=$1", [t.id, d]);
    await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'History','Planning details updated')", [t.id, u]);
    return fullTicket(q, t.id);
  },
  async work_ticket(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id);
    const t = await readTicket(q, p, a.p_ticket, true);
    if (!t || !canRead(t, r, u)) throw deny("Ticket permission denied");
    if (a.p_version !== t.version) throw new ApiError(409, "Ticket changed. Refresh and retry.");
    const assignee = a.p_assignee == null || a.p_assignee === "" ? null : uuidArg(a.p_assignee, "assignee");
    const publish = a.p_publish === true;
    const status = str(a.p_status), root = str(a.p_root), resolution = typeof a.p_resolution === "string" ? a.p_resolution : null;
    const worker = ADMINS.includes(r) || (r === "Support" && t.assignee === u);
    if (!worker) {
      const allowed = t.creator === u &&
        ((t.status === "Awaiting confirmation" && ["Closed", "Reopened"].includes(status)) || (t.status === "Closed" && status === "Reopened"));
      if (!allowed || assignee !== t.assignee || root !== t.root || resolution !== t.resolution || publish) throw deny("Workflow permission denied");
    }
    if (!ADMINS.includes(r) && (assignee !== t.assignee || publish)) throw deny("Assignment/publication requires administrator");
    if (assignee) {
      const ar = await roleFor(q, p, assignee);
      if (!ar || !["Owner", "Admin", "Support"].includes(ar)) throw bad("Invalid assignee");
    }
    if (!C.root.includes(root) || !C.status.includes(status) || resolution == null || resolution.length > 4000) throw bad("Invalid workflow");
    if (["Closed", "Awaiting confirmation"].includes(status) && !resolution.trim()) throw bad("Resolution summary required");
    if (["Assigned", "In progress", "Awaiting confirmation"].includes(status) && !assignee) throw bad("Assign a support member first");
    if (publish && status !== "Closed") throw bad("Only closed resolutions can be published");
    await q.query(
      `update mdpy_tickets set status=$2,assignee=$3,root=$4,resolution=$5,published=$6,
       closed_at=case when $2='Closed' then coalesce(closed_at,now()) else null end,version=version+1,updated_at=now() where id=$1`,
      [t.id, status, assignee, root, resolution.trim(), publish],
    );
    await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'History',$3)", [t.id, u, "Workflow updated: " + status]);
    return fullTicket(q, t.id);
  },
  async comment(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const body = str(a.p_body).trim();
    if (body.length < 1 || body.length > 4000) throw bad("Invalid comment");
    const t = await readTicket(q, uuidArg(a.p_id), a.p_ticket);
    if (!t || !canRead(t, r, u)) throw deny("Ticket permission denied");
    await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'Comment',$3)", [t.id, u, body]);
    return null;
  },
  async review_request(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ADMINS);
    const p = uuidArg(a.p_id), target = uuidArg(a.p_user, "user");
    const { rows } = await q.query("select role from mdpy_requests where project_id=$1 and user_id=$2 for update", [p, target]);
    if (!rows[0]) throw bad("Request not found");
    if (rows[0].role === "Admin" && r !== "Owner") throw deny("Owner approval required");
    if (a.p_approve === true)
      await q.query("insert into mdpy_members(project_id,user_id,role) values($1,$2,$3) on conflict do nothing", [p, target, rows[0].role]);
    await q.query("delete from mdpy_requests where project_id=$1 and user_id=$2", [p, target]);
    return null;
  },
  async member_change(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ADMINS);
    const p = uuidArg(a.p_id), target = uuidArg(a.p_user, "user");
    const role = a.p_role == null ? null : str(a.p_role);
    const { rows } = await q.query("select role from mdpy_members where project_id=$1 and user_id=$2 for update", [p, target]);
    const old = rows[0]?.role;
    if (!old || target === u || old === "Owner" || (r !== "Owner" && (old === "Admin" || role === "Admin"))) throw deny("Role change denied");
    if (role !== null && !["Planner", "Support", "Admin"].includes(role)) throw bad("Invalid role");
    if (role === null || role === "Planner")
      await q.query(
        `update mdpy_tickets set assignee=null,status=case when status in ('Assigned','In progress','Awaiting confirmation') then 'Open' else status end,
         version=version+1,updated_at=now() where project_id=$1 and assignee=$2`,
        [p, target],
      );
    if (role === null) await q.query("delete from mdpy_members where project_id=$1 and user_id=$2", [p, target]);
    else await q.query("update mdpy_members set role=$3 where project_id=$1 and user_id=$2", [p, target, role]);
    return null;
  },
  async milestone(q, u, a) {
    await requireRole(q, a.p_id, u, ADMINS);
    const p = uuidArg(a.p_id);
    if (a.p_remove != null) {
      await q.query("delete from mdpy_milestones where id=$1 and project_id=$2", [uuidArg(a.p_remove, "milestone"), p]);
      return null;
    }
    const title = str(a.p_title).trim(), due = str(a.p_due);
    if (title.length < 1 || title.length > 180) throw bad("Invalid milestone");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || isNaN(+new Date(due))) throw bad("Invalid date");
    await q.query("insert into mdpy_milestones(project_id,title,due) values($1,$2,$3)", [p, title, due]);
    return null;
  },
  async settings(q, u, a) {
    await requireRole(q, a.p_id, u, ADMINS);
    const name = str(a.p_name).trim();
    if (name.length < 1 || name.length > 100 || !C.app.includes(a.p_app)) throw bad("Invalid project");
    await q.query(
      "update mdpy_projects set name=$2,app=$3,join_code=case when $4 then $5 else join_code end where id=$1",
      [uuidArg(a.p_id), name, a.p_app, a.p_rotate === true, newCode()],
    );
    return null;
  },
  async cycle(q, u, a) {
    await requireRole(q, a.p_id, u, ANY);
    const { rows } = await q.query(
      "select task_key from mdpy_cycle_completion where project_id=$1 and user_id=$2 and cycle_month=$3 order by task_key",
      [uuidArg(a.p_id), u, cycleMonth(a.p_month)],
    );
    return rows.map((r) => r.task_key);
  },
  async cycle_toggle(q, u, a) {
    await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id), m = cycleMonth(a.p_month);
    if (typeof a.p_done !== "boolean" || !CYCLE_TASKS.includes(a.p_task)) throw bad("Invalid cycle task");
    if (a.p_done)
      await q.query("insert into mdpy_cycle_completion(project_id,user_id,cycle_month,task_key) values($1,$2,$3,$4) on conflict do nothing", [p, u, m, a.p_task]);
    else
      await q.query("delete from mdpy_cycle_completion where project_id=$1 and user_id=$2 and cycle_month=$3 and task_key=$4", [p, u, m, a.p_task]);
    return null;
  },
  // One transaction: every row is permission- and version-checked; any failure rolls back the batch.
  // Only planning fields can change; workflow fields and IDs are not editable here.
  async bulk_update(q, u, a) {
    const r = await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id);
    const rows = a.p_rows;
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) throw bad("Update 1–100 rows per batch");
    const ids = rows.map((x: any) => (x && typeof x === "object" ? str(x.ticket_id).toLowerCase() : ""));
    if (new Set(ids).size !== rows.length || ids.some((id) => !isUuid(id))) throw bad("Duplicate or missing ticket keys");
    const order = rows.map((x: any, i: number) => [ids[i], x] as const).sort((x, y) => x[0].localeCompare(y[0]));
    let n = 0;
    for (const [id, item] of order) {
      if (Array.isArray(item) || Object.keys(item).some((k) => !["ticket_id", "version", "changes"].includes(k)) ||
        typeof item.version !== "number" || !item.changes || typeof item.changes !== "object" || Array.isArray(item.changes) ||
        !Object.keys(item.changes).length) throw bad("Invalid bulk update row");
      const t = await readTicket(q, p, id, true);
      if (!t || !canEdit(t, r, u)) throw deny("Ticket edit denied");
      if (item.version !== t.version) throw new ApiError(409, "Ticket changed. Export again and retry.");
      const changes: Record<string, unknown> = { ...item.changes };
      // Restore spreadsheet-escaped values that exactly match the existing text.
      for (const [k, v] of Object.entries(changes)) {
        const cur = t.data?.[k];
        if (typeof v === "string" && typeof cur === "string" && v === "'" + cur && /^\s*[=+@-]|^[\t\r\n]/.test(cur)) changes[k] = cur;
      }
      const d = validate({ ...t.data, ...changes });
      if (JSON.stringify(d) === JSON.stringify(validate(t.data))) continue;
      await q.query("update mdpy_tickets set data=$2,version=version+1,updated_at=now(),published=false where id=$1", [t.id, d]);
      await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'History','Planning details updated (bulk CSV)')", [t.id, u]);
      n++;
    }
    return n;
  },
  async import(q, u, a) {
    await requireRole(q, a.p_id, u, ANY);
    const p = uuidArg(a.p_id);
    if (!Array.isArray(a.p_rows) || a.p_rows.length < 1 || a.p_rows.length > 100) throw bad("Import 1–100 rows per batch");
    const rows = a.p_rows.map(validate);
    await q.query("select 1 from mdpy_projects where id=$1 for update", [p]);
    let count = 0;
    for (const d of rows) {
      const dup = await q.query("select 1 from mdpy_tickets where project_id=$1 and creator=$2 and data=$3::jsonb limit 1", [p, u, d]);
      if (dup.rows.length) continue;
      const n = (await q.query("update mdpy_projects set seq=seq+1 where id=$1 returning seq", [p])).rows[0].seq;
      const t = (await q.query("insert into mdpy_tickets(project_id,no,creator,data) values($1,$2,$3,$4) returning id", [p, n, u, d])).rows[0];
      await q.query("insert into mdpy_events(ticket_id,actor,kind,body) values($1,$2,'History','Imported from CSV')", [t.id, u]);
      count++;
    }
    return count;
  },
};

async function inTransaction<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const client = await getDatabase().pool.connect();
  try {
    await client.query("begin");
    const out = await fn(client as unknown as Q);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function currentUser(q: Q, req: Request) {
  const token = readCookie(req);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const { rows } = await q.query(
    "select u.id,u.email,u.name from mdpy_sessions s join mdpy_users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at>now()",
    [hash(token)],
  );
  return rows[0] || null;
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, "");
  try {
    if (req.method !== "POST") return json(405, { error: "Use POST." });
    const origin = req.headers.get("origin");
    if (origin && origin !== url.origin) return json(403, { error: "Invalid request origin." });
    if (!req.headers.get("content-type")?.startsWith("application/json")) return json(415, { error: "Expected JSON." });
    const text = await req.text();
    if (text.length > 2_500_000) return json(413, { error: "Request too large." });
    let args: any = {};
    try { args = text ? JSON.parse(text) : {}; } catch { return json(400, { error: "Invalid JSON." }); }
    if (!args || typeof args !== "object" || Array.isArray(args)) args = {};

    if (route === "login") {
      const name = str(args.name).trim().replace(/\s+/g, " ");
      const email = str(args.email).trim().toLowerCase();
      if (name.length < 2 || name.length > 80) return json(400, { error: "Enter your name (2–80 characters)." });
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json(400, { error: "Enter a valid email address." });
      const token = randomBytes(32).toString("hex");
      const user = await inTransaction(async (q) => {
        const u = (await q.query(
          "insert into mdpy_users(email,name) values($1,$2) on conflict(email) do update set name=excluded.name returning id,email,name",
          [email, name],
        )).rows[0];
        await q.query("delete from mdpy_sessions where expires_at<now()");
        await q.query(
          `insert into mdpy_sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '${SESSION_DAYS} days')`,
          [hash(token), u.id],
        );
        return u;
      });
      return json(200, user, { "Set-Cookie": sessionCookie(token, SESSION_DAYS * 86400) });
    }
    if (route === "logout") {
      const token = readCookie(req);
      if (token) await getDatabase().pool.query("delete from mdpy_sessions where token_hash=$1", [hash(token)]);
      return json(200, null, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (route === "me") {
      const user = await currentUser(getDatabase().pool as unknown as Q, req);
      return json(200, user);
    }
    const m = /^rpc\/([a-z_]+)$/.exec(route);
    const handler = m && Object.hasOwn(rpc, m[1]) ? rpc[m[1]] : null;
    if (!handler) return json(404, { error: "Unknown action." });
    const result = await inTransaction(async (q) => {
      const user = await currentUser(q, req);
      if (!user) throw new ApiError(401, "Please sign in again.");
      return handler(q, user.id, args);
    });
    return json(200, result);
  } catch (e) {
    if (e instanceof ApiError) return json(e.status, { error: e.message });
    console.error("desk api error", route, e);
    return json(500, { error: "Request failed. Try again." });
  }
};

export const config: Config = { path: "/api/*" };
