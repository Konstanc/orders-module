-- Coupon codes are matched case-insensitively by the client, so two codes that
-- differ only by letter case are ambiguous. This fails if such duplicates
-- already exist; resolve them before running the migration.
CREATE UNIQUE INDEX "discount_coupons_customer_id_code_ci_unique" ON "discount_coupons" USING btree ("customer_id",lower("code"));
