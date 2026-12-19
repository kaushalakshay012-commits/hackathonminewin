CREATE TABLE "mdpy_cycle_completion" (
	"project_id" uuid,
	"user_id" uuid,
	"cycle_month" date,
	"task_key" text,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mdpy_cycle_completion_pkey" PRIMARY KEY("project_id","user_id","cycle_month","task_key")
);
--> statement-breakpoint
ALTER TABLE "mdpy_cycle_completion" ADD CONSTRAINT "mdpy_cycle_completion_tZq6tlB6RQ4D_fkey" FOREIGN KEY ("project_id","user_id") REFERENCES "mdpy_members"("project_id","user_id") ON DELETE CASCADE;