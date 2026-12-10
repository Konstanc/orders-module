import type { Category } from '../products/product.contract.js';

/**
 * Canonical shape of a discount coupon returned with the signed-in customer.
 *
 * Only coupons the customer can still use are returned, so there is no expiry
 * flag on the response: the API filters expired coupons out.
 *
 * Coupon codes are matched case-insensitively by the client, so the database
 * keeps them unique per customer ignoring case.
 */
export type DiscountCoupon = {
  code: string;
  discountPercentage: number;
  category: Category | null;
};
