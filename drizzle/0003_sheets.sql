CREATE TABLE "sheet_items" (
	"user_id" integer NOT NULL,
	"sheet_id" integer NOT NULL,
	"problem_id" integer NOT NULL,
	"day" integer NOT NULL,
	"day_label" text NOT NULL,
	"sort" integer NOT NULL,
	"sprint" integer,
	CONSTRAINT "sheet_items_sheet_id_problem_id_pk" PRIMARY KEY("sheet_id","problem_id")
);
--> statement-breakpoint
CREATE TABLE "sheets" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"name" text NOT NULL,
	"active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sheets_user_id_id" UNIQUE("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "problems" ALTER COLUMN "day" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "problems" ALTER COLUMN "day_label" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "problems" ALTER COLUMN "sort" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "completed_sheet_id" integer;--> statement-breakpoint
ALTER TABLE "sheet_items" ADD CONSTRAINT "sheet_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_items" ADD CONSTRAINT "sheet_items_own_sheet" FOREIGN KEY ("user_id","sheet_id") REFERENCES "public"."sheets"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_items" ADD CONSTRAINT "sheet_items_own_problem" FOREIGN KEY ("user_id","problem_id") REFERENCES "public"."problems"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheets" ADD CONSTRAINT "sheets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sheet_items_user" ON "sheet_items" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sheets_one_active" ON "sheets" USING btree ("user_id") WHERE "sheets"."active";--> statement-breakpoint

-- Names the column, because a plain SET NULL would also clear user_id.
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_own_sheet" FOREIGN KEY ("user_id","completed_sheet_id") REFERENCES "public"."sheets"("user_id","id") ON DELETE SET NULL ("completed_sheet_id") ON UPDATE no action;
--> statement-breakpoint
-- Written by hand: each person's plan becomes their first sheet, and the active one.
INSERT INTO "sheets" ("user_id", "name", "active", "created_at") SELECT DISTINCT "user_id", 'My plan', true, now() FROM "problems" ORDER BY "user_id";
--> statement-breakpoint
-- Day 0 held finished items that a later import dropped. They belong to no sheet.
INSERT INTO "sheet_items" ("user_id", "sheet_id", "problem_id", "day", "day_label", "sort", "sprint")
SELECT p."user_id", s."id", p."id", p."day", p."day_label", p."sort", p."sprint" FROM "problems" p JOIN "sheets" s ON s."user_id" = p."user_id" WHERE p."day" > 0;
