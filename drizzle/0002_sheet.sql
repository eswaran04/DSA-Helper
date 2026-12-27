ALTER TABLE "problems" ADD COLUMN "subject" text;--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "sprint" integer;--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "done_before" boolean DEFAULT false NOT NULL;