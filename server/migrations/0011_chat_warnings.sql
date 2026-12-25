CREATE TABLE "user_warnings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"admin_id" uuid,
	"thread_id" uuid,
	"reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" varchar(300),
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_admin_id_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_thread_id_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_warnings_user_idx" ON "user_warnings" USING btree ("user_id","at");--> statement-breakpoint
-- Warnings given before this table existed: one per review that closed someone's flagged messages as "warned".
INSERT INTO "user_warnings" ("user_id", "admin_id", "thread_id", "reasons", "at")
SELECT m."sender_id", m."reviewed_by", m."thread_id", coalesce(array_agg(DISTINCT r) FILTER (WHERE r IS NOT NULL), '{}'::text[]), m."reviewed_at"
FROM "messages" m LEFT JOIN LATERAL unnest(m."flag_reasons") r ON true
WHERE m."review_outcome" = 'warned' AND m."reviewed_at" IS NOT NULL
GROUP BY m."sender_id", m."reviewed_by", m."thread_id", m."reviewed_at";
