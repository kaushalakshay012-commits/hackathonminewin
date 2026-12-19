import { pgTable, uuid, text, timestamp, bigint, integer, boolean, jsonb, date, primaryKey, index, unique, foreignKey } from "drizzle-orm/pg-core";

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
