CREATE TABLE "board_images" (
	"user_id" integer NOT NULL,
	"problem_id" integer NOT NULL,
	"file_id" text NOT NULL,
	"mime_type" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "board_images_problem_id_file_id_pk" PRIMARY KEY("problem_id","file_id")
);
--> statement-breakpoint
CREATE TABLE "boards" (
	"user_id" integer NOT NULL,
	"problem_id" integer PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"elements" json NOT NULL,
	"background" text,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board_images" ADD CONSTRAINT "board_images_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_images" ADD CONSTRAINT "board_images_own_problem" FOREIGN KEY ("user_id","problem_id") REFERENCES "public"."problems"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_own_problem" FOREIGN KEY ("user_id","problem_id") REFERENCES "public"."problems"("user_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_images_user" ON "board_images" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "boards_user" ON "boards" USING btree ("user_id");