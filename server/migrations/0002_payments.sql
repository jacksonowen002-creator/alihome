CREATE TYPE "public"."payment_channel" AS ENUM('card', 'transfer', 'ussd');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('initialized', 'held', 'released', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."wallet_kind" AS ENUM('earning', 'withdrawal');--> statement-breakpoint
CREATE TYPE "public"."wallet_status" AS ENUM('credited', 'pending', 'paid', 'rejected');--> statement-breakpoint
CREATE SEQUENCE "public"."withdrawal_ref_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 200 CACHE 1;--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"bank_code" varchar(12) NOT NULL,
	"bank_name" varchar(80) NOT NULL,
	"account_number" varchar(10) NOT NULL,
	"holder" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"reference" varchar(40) NOT NULL,
	"amount" integer NOT NULL,
	"channel" "payment_channel" NOT NULL,
	"status" "payment_status" DEFAULT 'initialized' NOT NULL,
	"paid_at" timestamp with time zone,
	"commission" integer,
	"refunded" integer,
	"settled_at" timestamp with time zone,
	"refund_state" varchar(12),
	"refund_attempts" integer DEFAULT 0 NOT NULL,
	"refund_try_at" timestamp with time zone,
	"duplicate" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_reference_unique" UNIQUE("reference"),
	CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "wallet_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"kind" "wallet_kind" NOT NULL,
	"status" "wallet_status" NOT NULL,
	"title" varchar(160) NOT NULL,
	"ref" varchar(20) NOT NULL,
	"amount" integer NOT NULL,
	"gross" integer,
	"commission" integer,
	"booking_id" uuid,
	"bank_account_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_sign" CHECK (("wallet_entries"."kind" = 'earning' and "wallet_entries"."amount" > 0) or ("wallet_entries"."kind" = 'withdrawal' and "wallet_entries"."amount" < 0))
);
--> statement-breakpoint
ALTER TABLE "booking_events" ADD COLUMN "seq" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "booking_events_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_provider_id_users_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_provider_id_users_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_accounts_provider_number_uq" ON "bank_accounts" USING btree ("provider_id","bank_code","account_number");--> statement-breakpoint
CREATE INDEX "payments_booking_idx" ON "payments" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_one_paid_per_booking_uq" ON "payments" USING btree ("booking_id") WHERE status in ('held', 'released') or (status = 'refunded' and not duplicate);--> statement-breakpoint
CREATE INDEX "payments_refund_queue_idx" ON "payments" USING btree ("refund_state") WHERE refund_state in ('pending', 'sending');--> statement-breakpoint
CREATE INDEX "wallet_provider_idx" ON "wallet_entries" USING btree ("provider_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_one_earning_per_booking_uq" ON "wallet_entries" USING btree ("booking_id") WHERE kind = 'earning';