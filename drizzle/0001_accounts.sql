-- Written by hand: existing rows must be given to the owner before user_id becomes required.
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"google_sub" text,
	"email" text,
	"name" text,
	"is_owner" boolean DEFAULT false NOT NULL,
	"blocked_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "users_google_sub_unique" UNIQUE("google_sub")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "users_one_owner" ON "users" USING btree ("is_owner") WHERE "users"."is_owner";
--> statement-breakpoint
-- The owner's account, claimed by the first login that matches OWNER_EMAIL.
INSERT INTO "users" ("is_owner", "created_at") VALUES (true, now());
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"signups_open" boolean NOT NULL
);
--> statement-breakpoint
INSERT INTO "app_settings" ("id", "signups_open") VALUES (1, false);
--> statement-breakpoint
CREATE TABLE "logins" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "logins" ADD CONSTRAINT "logins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "logins_user" ON "logins" USING btree ("user_id");
--> statement-breakpoint
DROP TABLE "login_attempts";
--> statement-breakpoint
ALTER TABLE "attempts" DROP CONSTRAINT "attempts_problem_id_problems_id_fk";
--> statement-breakpoint
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_focus_problem_id_problems_id_fk";
--> statement-breakpoint
DROP INDEX "problems_day";
--> statement-breakpoint
DROP INDEX "sessions_one_active";
--> statement-breakpoint
ALTER TABLE "settings" DROP CONSTRAINT "settings_pkey";
--> statement-breakpoint
ALTER TABLE "daily_choices" DROP CONSTRAINT "daily_choices_pkey";
--> statement-breakpoint
ALTER TABLE "push_log" DROP CONSTRAINT "push_log_study_date_kind_pk";
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "settings" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "problems" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "problems" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "attempts" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "attempts" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "sessions" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "daily_choices" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "daily_choices" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "daily_choices" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "daily_choices" ADD CONSTRAINT "daily_choices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "push_subscriptions" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "push_log" ADD COLUMN "user_id" integer;
--> statement-breakpoint
UPDATE "push_log" SET "user_id" = (SELECT "id" FROM "users" WHERE "is_owner");
--> statement-breakpoint
ALTER TABLE "push_log" ALTER COLUMN "user_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "push_log" ADD CONSTRAINT "push_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "settings" DROP COLUMN "id";
--> statement-breakpoint
ALTER TABLE "settings" ADD PRIMARY KEY ("user_id");
--> statement-breakpoint
ALTER TABLE "daily_choices" ADD CONSTRAINT "daily_choices_user_id_study_date_pk" PRIMARY KEY("user_id","study_date");
--> statement-breakpoint
ALTER TABLE "push_log" ADD CONSTRAINT "push_log_user_id_study_date_kind_pk" PRIMARY KEY("user_id","study_date","kind");
--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_user_id_id" UNIQUE("user_id","id");
--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_own_problem" FOREIGN KEY ("user_id","problem_id") REFERENCES "public"."problems"("user_id","id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- Names the column, because a plain SET NULL would also clear user_id.
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_own_problem" FOREIGN KEY ("user_id","focus_problem_id") REFERENCES "public"."problems"("user_id","id") ON DELETE SET NULL ("focus_problem_id") ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "problems_user_day" ON "problems" USING btree ("user_id","day","sort");
--> statement-breakpoint
CREATE INDEX "attempts_user" ON "attempts" USING btree ("user_id","study_date");
--> statement-breakpoint
CREATE INDEX "sessions_user" ON "sessions" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_one_active" ON "sessions" USING btree ("user_id") WHERE "sessions"."ended_at" is null;
--> statement-breakpoint
CREATE INDEX "push_subscriptions_user" ON "push_subscriptions" USING btree ("user_id");
