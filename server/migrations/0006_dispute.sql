ALTER TABLE "complaints" ADD COLUMN "thread" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "complaints" ADD COLUMN "respond_by" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "complaints" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
-- Disputes already open get the same 48 hours from when they were opened.
UPDATE "complaints" SET "respond_by" = "created_at" + interval '48 hours' WHERE "want" IS NOT NULL AND "decision" IS NULL AND "response" IS NULL;
