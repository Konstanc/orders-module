/**
 * Canonical shape of the customer data returned by the customers API.
 *
 * This file must stay free of runtime dependencies: the client imports it
 * type-only (`import type`) so both sides share one contract without pulling
 * server code into the browser bundle.
 */
export type CustomerCountry = 'GB' | 'IE';
export type CustomerCurrency = 'GBP' | 'EUR';

export type Customer = {
  id: string;
  name: string;
  email: string;
  deliveryCountry: CustomerCountry;
  orderCurrency: CustomerCurrency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
};
