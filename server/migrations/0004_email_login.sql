ALTER TABLE "otp_codes" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "otp_codes" ADD COLUMN "email" varchar(254);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "otp_email_role_idx" ON "otp_codes" USING btree ("email","role","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_verified_email_role_uq" ON "users" USING btree ("email","role") WHERE "users"."email_verified_at" is not null;--> statement-breakpoint
ALTER TABLE "otp_codes" ADD CONSTRAINT "otp_codes_one_target" CHECK (num_nonnulls("otp_codes"."phone", "otp_codes"."email") = 1);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_has_login" CHECK ("users"."phone" is not null or "users"."email_verified_at" is not null);