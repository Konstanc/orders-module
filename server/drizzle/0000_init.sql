CREATE TYPE "public"."category" AS ENUM('furniture', 'electronics');--> statement-breakpoint
CREATE TYPE "public"."delivery_country" AS ENUM('GB', 'IE');--> statement-breakpoint
CREATE TYPE "public"."order_currency" AS ENUM('GBP', 'EUR');--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"delivery_country" "delivery_country" NOT NULL,
	"order_currency" "order_currency" NOT NULL,
	"completed_orders_count" integer DEFAULT 0 NOT NULL,
	"abandoned_orders_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "customers_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "discount_coupons" (
	"customer_id" uuid NOT NULL,
	"code" text NOT NULL,
	"expired" boolean DEFAULT false NOT NULL,
	"discount_percentage" numeric(5, 2) NOT NULL,
	"category" "category",
	CONSTRAINT "discount_coupons_customer_id_code_pk" PRIMARY KEY("customer_id","code"),
	CONSTRAINT "discount_coupons_percentage_range" CHECK ("discount_coupons"."discount_percentage" >= 0 and "discount_coupons"."discount_percentage" <= 100)
);
--> statement-breakpoint
CREATE TABLE "price_list" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"gbp_minor" integer,
	"eur_minor" integer
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"short_description" text NOT NULL,
	"in_stock" integer DEFAULT 0 NOT NULL,
	"allow_selling_when_out_of_stock" boolean DEFAULT false NOT NULL,
	"category" "category"
);
--> statement-breakpoint
ALTER TABLE "discount_coupons" ADD CONSTRAINT "discount_coupons_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list" ADD CONSTRAINT "price_list_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;