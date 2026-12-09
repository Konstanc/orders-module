/**
 * Canonical shape of the product data returned by the products API.
 *
 * This file must stay free of runtime dependencies: the client imports it
 * type-only (`import type`) so both sides share one contract without pulling
 * server code into the browser bundle.
 */
export type Category = 'furniture' | 'electronics';

export type ProductPrices = {
  gbpMinor: number | null;
  eurMinor: number | null;
};

export type Product = {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: Category | null;
  prices: ProductPrices | null;
};
