CREATE TABLE "mdpy_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mdpy_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"ticket_id" uuid NOT NULL,
	"actor" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mdpy_members" (
	"project_id" uuid,
	"user_id" uuid,
	"role" text NOT NULL,
	CONSTRAINT "mdpy_members_pkey" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "mdpy_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mdpy_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL,
	"app" text NOT NULL,
	"join_code" text NOT NULL UNIQUE,
	"seq" bigint DEFAULT 1000 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mdpy_requests" (
	"project_id" uuid,
	"user_id" uuid,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mdpy_requests_pkey" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "mdpy_sessions" (
	"token_hash" text PRIMARY KEY,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mdpy_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"project_id" uuid NOT NULL,
	"no" bigint NOT NULL,
	"creator" uuid NOT NULL,
	"assignee" uuid,
	"data" jsonb NOT NULL,
	"status" text DEFAULT 'Open' NOT NULL,
	"root" text DEFAULT 'Not assessed' NOT NULL,
	"resolution" text DEFAULT '' NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "mdpy_tickets_project_no" UNIQUE("project_id","no")
);
--> statement-breakpoint
CREATE TABLE "mdpy_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "mdpy_events_ticket" ON "mdpy_events" ("ticket_id","id");--> statement-breakpoint
CREATE INDEX "mdpy_members_user" ON "mdpy_members" ("user_id");--> statement-breakpoint
CREATE INDEX "mdpy_sessions_user" ON "mdpy_sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "mdpy_tickets_project_created" ON "mdpy_tickets" ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "mdpy_tickets_creator" ON "mdpy_tickets" ("project_id","creator");--> statement-breakpoint
CREATE INDEX "mdpy_tickets_assignee" ON "mdpy_tickets" ("project_id","assignee");--> statement-breakpoint
ALTER TABLE "mdpy_events" ADD CONSTRAINT "mdpy_events_ticket_id_mdpy_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "mdpy_tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_events" ADD CONSTRAINT "mdpy_events_actor_mdpy_users_id_fkey" FOREIGN KEY ("actor") REFERENCES "mdpy_users"("id");--> statement-breakpoint
ALTER TABLE "mdpy_members" ADD CONSTRAINT "mdpy_members_project_id_mdpy_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "mdpy_projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_members" ADD CONSTRAINT "mdpy_members_user_id_mdpy_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "mdpy_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_milestones" ADD CONSTRAINT "mdpy_milestones_project_id_mdpy_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "mdpy_projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_requests" ADD CONSTRAINT "mdpy_requests_project_id_mdpy_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "mdpy_projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_requests" ADD CONSTRAINT "mdpy_requests_user_id_mdpy_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "mdpy_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_sessions" ADD CONSTRAINT "mdpy_sessions_user_id_mdpy_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "mdpy_users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_tickets" ADD CONSTRAINT "mdpy_tickets_project_id_mdpy_projects_id_fkey" FOREIGN KEY ("project_id") REFERENCES "mdpy_projects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "mdpy_tickets" ADD CONSTRAINT "mdpy_tickets_creator_mdpy_users_id_fkey" FOREIGN KEY ("creator") REFERENCES "mdpy_users"("id");--> statement-breakpoint
ALTER TABLE "mdpy_tickets" ADD CONSTRAINT "mdpy_tickets_assignee_mdpy_users_id_fkey" FOREIGN KEY ("assignee") REFERENCES "mdpy_users"("id");