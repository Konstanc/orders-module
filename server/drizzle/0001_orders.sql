CREATE TYPE "public"."email_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."order_email_type" AS ENUM('order_confirmation');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('awaiting_payment', 'confirmed', 'expired', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'failed', 'paid', 'expired', 'refunded');--> statement-breakpoint
CREATE TABLE "order_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"type" "order_email_type" NOT NULL,
	"recipient_email" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" "email_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_attempt_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "order_emails_attempts_non_negative" CHECK ("order_emails"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"name" text NOT NULL,
	"category" "category",
	"quantity" integer NOT NULL,
	"unit_price_minor" integer NOT NULL,
	"line_subtotal_minor" integer NOT NULL,
	"discount_minor" integer NOT NULL,
	"vat_rate_percent" numeric(5, 2) NOT NULL,
	"vat_minor" integer NOT NULL,
	"line_total_minor" integer NOT NULL,
	CONSTRAINT "order_items_quantity_range" CHECK ("order_items"."quantity" > 0 and "order_items"."quantity" <= 99),
	CONSTRAINT "order_items_amounts_non_negative" CHECK ("order_items"."unit_price_minor" >= 0 and "order_items"."line_subtotal_minor" >= 0 and "order_items"."discount_minor" >= 0 and "order_items"."vat_minor" >= 0 and "order_items"."line_total_minor" >= 0),
	CONSTRAINT "order_items_vat_rate_range" CHECK ("order_items"."vat_rate_percent" >= 0 and "order_items"."vat_rate_percent" <= 100),
	CONSTRAINT "order_items_discount_within_subtotal" CHECK ("order_items"."discount_minor" <= "order_items"."line_subtotal_minor"),
	CONSTRAINT "order_items_total_formula" CHECK ("order_items"."line_total_minor" = "order_items"."line_subtotal_minor" - "order_items"."discount_minor" + "order_items"."vat_minor")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"status" "order_status" DEFAULT 'awaiting_payment' NOT NULL,
	"payment_status" "payment_status" DEFAULT 'pending' NOT NULL,
	"delivery_country" "delivery_country" NOT NULL,
	"currency" "order_currency" NOT NULL,
	"subtotal_minor" integer NOT NULL,
	"discount_minor" integer NOT NULL,
	"vat_minor" integer NOT NULL,
	"total_minor" integer NOT NULL,
	"vat_rate_percent" numeric(5, 2) NOT NULL,
	"coupon_code" text,
	"coupon_discount_percentage" numeric(5, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"refund_amount_minor" integer,
	CONSTRAINT "orders_amounts_non_negative" CHECK ("orders"."subtotal_minor" >= 0 and "orders"."discount_minor" >= 0 and "orders"."vat_minor" >= 0),
	CONSTRAINT "orders_discount_within_subtotal" CHECK ("orders"."discount_minor" <= "orders"."subtotal_minor"),
	CONSTRAINT "orders_total_formula" CHECK ("orders"."total_minor" = "orders"."subtotal_minor" - "orders"."discount_minor" + "orders"."vat_minor"),
	CONSTRAINT "orders_vat_rate_range" CHECK ("orders"."vat_rate_percent" >= 0 and "orders"."vat_rate_percent" <= 100),
	CONSTRAINT "orders_refund_consistency" CHECK (("orders"."status" <> 'refunded' and "orders"."refund_amount_minor" is null) or ("orders"."status" = 'refunded' and "orders"."refund_amount_minor" = "orders"."total_minor")),
	CONSTRAINT "orders_country_currency_consistency" CHECK (("orders"."delivery_country" = 'GB' and "orders"."currency" = 'GBP') or ("orders"."delivery_country" = 'IE' and "orders"."currency" = 'EUR')),
	CONSTRAINT "orders_status_payment_consistency" CHECK (("orders"."status" = 'awaiting_payment' and "orders"."payment_status" in ('pending', 'failed')) or ("orders"."status" = 'confirmed' and "orders"."payment_status" = 'paid') or ("orders"."status" = 'expired' and "orders"."payment_status" = 'expired') or ("orders"."status" = 'refunded' and "orders"."payment_status" = 'refunded')),
	CONSTRAINT "orders_coupon_pair_consistency" CHECK (("orders"."coupon_code" is null and "orders"."coupon_discount_percentage" is null) or ("orders"."coupon_code" is not null and "orders"."coupon_discount_percentage" is not null))
);
--> statement-breakpoint
ALTER TABLE "order_emails" ADD CONSTRAINT "order_emails_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "order_emails_order_id_type_unique" ON "order_emails" USING btree ("order_id","type");--> statement-breakpoint
CREATE INDEX "order_emails_status_next_attempt_at_idx" ON "order_emails" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE UNIQUE INDEX "order_items_order_id_product_id_unique" ON "order_items" USING btree ("order_id","product_id");--> statement-breakpoint
CREATE INDEX "order_items_product_id_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "orders_customer_id_created_at_idx" ON "orders" USING btree ("customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "orders_awaiting_payment_expires_at_idx" ON "orders" USING btree ("expires_at") WHERE "orders"."status" = 'awaiting_payment';--> statement-breakpoint
CREATE INDEX "orders_paid_at_idx" ON "orders" USING btree ("paid_at") WHERE "orders"."paid_at" is not null;