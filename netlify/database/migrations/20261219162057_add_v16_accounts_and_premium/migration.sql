CREATE TABLE "accounts" (
	"id" text PRIMARY KEY,
	"email" text NOT NULL UNIQUE,
	"username" text NOT NULL,
	"company" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text NOT NULL,
	"disabled" integer DEFAULT 0 NOT NULL,
	"premium_until" bigint DEFAULT 0 NOT NULL,
	"payment_state" text DEFAULT 'not recorded' NOT NULL,
	CONSTRAINT "accounts_role_check" CHECK ("role" in ('user','owner'))
);
--> statement-breakpoint
CREATE TABLE "audit" (
	"id" text PRIMARY KEY,
	"owner_id" text NOT NULL,
	"action" text NOT NULL,
	"target" text NOT NULL,
	"created" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invites" (
	"token_hash" text PRIMARY KEY,
	"email" text NOT NULL,
	"username" text NOT NULL,
	"company" text NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "limits" (
	"id" text PRIMARY KEY,
	"count" integer NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "policies" (
	"feature" text PRIMARY KEY,
	"gated" integer NOT NULL,
	CONSTRAINT "policies_gated_check" CHECK ("gated" in (0,1))
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"feature" text NOT NULL,
	"status" text NOT NULL,
	"created" bigint NOT NULL,
	"notified" integer DEFAULT 0 NOT NULL,
	"decision_at" bigint
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"expires" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "invites_expiry" ON "invites" ("expires");--> statement-breakpoint
CREATE UNIQUE INDEX "one_pending" ON "requests" ("account_id") WHERE status = 'pending';--> statement-breakpoint
CREATE INDEX "sessions_expiry" ON "sessions" ("expires");--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_account_id_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_account_id_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE;