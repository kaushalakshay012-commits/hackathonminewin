import { pgTable, uuid, text, timestamp, bigint, integer, boolean, jsonb, date, primaryKey, index, uniqueIndex, unique, foreignKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("mdpy_users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("mdpy_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("mdpy_sessions_user").on(t.userId)]);

export const projects = pgTable("mdpy_projects", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  app: text().notNull(),
  joinCode: text("join_code").notNull().unique(),
  seq: bigint({ mode: "number" }).notNull().default(1000),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const members = pgTable("mdpy_members", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text().notNull(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("mdpy_members_user").on(t.userId)]);

export const requests = pgTable("mdpy_requests", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.projectId, t.userId] })]);

export const tickets = pgTable("mdpy_tickets", {
  id: uuid().primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  no: bigint({ mode: "number" }).notNull(),
  creator: uuid().notNull().references(() => users.id),
  assignee: uuid().references(() => users.id),
  data: jsonb().notNull(),
  status: text().notNull().default("Open"),
  root: text().notNull().default("Not assessed"),
  resolution: text().notNull().default(""),
  published: boolean().notNull().default(false),
  version: integer().notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [
  unique("mdpy_tickets_project_no").on(t.projectId, t.no),
  index("mdpy_tickets_project_created").on(t.projectId, t.createdAt),
  index("mdpy_tickets_creator").on(t.projectId, t.creator),
  index("mdpy_tickets_assignee").on(t.projectId, t.assignee),
]);

export const events = pgTable("mdpy_events", {
  id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
  actor: uuid().notNull().references(() => users.id),
  kind: text().notNull(),
  body: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("mdpy_events_ticket").on(t.ticketId, t.id)]);

export const milestones = pgTable("mdpy_milestones", {
  id: uuid().primaryKey().defaultRandom(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text().notNull(),
  due: date().notNull(),
});

// V8 monthly planning-cycle checklist: one row per completed task, per user and month.
export const cycleCompletion = pgTable("mdpy_cycle_completion", {
  projectId: uuid("project_id").notNull(),
  userId: uuid("user_id").notNull(),
  cycleMonth: date("cycle_month").notNull(),
  taskKey: text("task_key").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.projectId, t.userId, t.cycleMonth, t.taskKey] }),
  foreignKey({ columns: [t.projectId, t.userId], foreignColumns: [members.projectId, members.userId] }).onDelete("cascade"),
]);

// V16 admin-controlled verified accounts and premium access (netlify/functions/account.mjs, server/core.mjs).
// Timestamps are epoch milliseconds, matching the V16 server code.
export const v16Accounts = pgTable("accounts", {
  id: text().primaryKey(),
  email: text().notNull().unique(),
  username: text().notNull(),
  company: text().notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text().notNull(),
  disabled: integer().notNull().default(0),
  premiumUntil: bigint("premium_until", { mode: "number" }).notNull().default(0),
  paymentState: text("payment_state").notNull().default("not recorded"),
}, (t) => [check("accounts_role_check", sql`${t.role} in ('user','owner')`)]);

export const v16Sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  accountId: text("account_id").notNull().references(() => v16Accounts.id, { onDelete: "cascade" }),
  expires: bigint({ mode: "number" }).notNull(),
}, (t) => [index("sessions_expiry").on(t.expires)]);

export const v16Invites = pgTable("invites", {
  tokenHash: text("token_hash").primaryKey(),
  email: text().notNull(),
  username: text().notNull(),
  company: text().notNull(),
  expires: bigint({ mode: "number" }).notNull(),
}, (t) => [index("invites_expiry").on(t.expires)]);

export const v16Requests = pgTable("requests", {
  id: text().primaryKey(),
  accountId: text("account_id").notNull().references(() => v16Accounts.id),
  feature: text().notNull(),
  status: text().notNull(),
  created: bigint({ mode: "number" }).notNull(),
  notified: integer().notNull().default(0),
  decisionAt: bigint("decision_at", { mode: "number" }),
}, (t) => [uniqueIndex("one_pending").on(t.accountId).where(sql`status = 'pending'`)]);

export const v16Policies = pgTable("policies", {
  feature: text().primaryKey(),
  gated: integer().notNull(),
}, (t) => [check("policies_gated_check", sql`${t.gated} in (0,1)`)]);

export const v16Audit = pgTable("audit", {
  id: text().primaryKey(),
  ownerId: text("owner_id").notNull(),
  action: text().notNull(),
  target: text().notNull(),
  created: bigint({ mode: "number" }).notNull(),
});

export const v16Limits = pgTable("limits", {
  id: text().primaryKey(),
  count: integer().notNull(),
  expires: bigint({ mode: "number" }).notNull(),
});
