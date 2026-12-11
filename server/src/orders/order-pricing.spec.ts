import {
  OrderPricingLineInput,
  priceOrderLine,
  roundMinor,
  sumOrderTotals,
} from './order-pricing.js';

function line(
  overrides: Partial<OrderPricingLineInput> = {},
): OrderPricingLineInput {
  return {
    productId: 'product-1',
    name: 'Emperor Chair',
    category: 'furniture',
    quantity: 2,
    unitPriceMinor: 12_500,
    vatRatePercent: 20,
    discountPercentage: null,
    ...overrides,
  };
}

describe('order pricing', () => {
  it('prices a line without a discount', () => {
    expect(priceOrderLine(line())).toEqual({
      productId: 'product-1',
      name: 'Emperor Chair',
      category: 'furniture',
      quantity: 2,
      unitPriceMinor: 12_500,
      lineSubtotalMinor: 25_000,
      discountMinor: 0,
      vatRatePercent: 20,
      vatMinor: 5_000,
      lineTotalMinor: 30_000,
    });
  });

  it('applies discount then VAT to the discounted line amount', () => {
    expect(
      priceOrderLine(
        line({ quantity: 4, unitPriceMinor: 7_999, discountPercentage: 25 }),
      ),
    ).toMatchObject({
      lineSubtotalMinor: 31_996,
      discountMinor: 7_999,
      vatRatePercent: 20,
      vatMinor: 4_799,
      lineTotalMinor: 28_796,
    });
  });

  it('rounds line discount and VAT to the nearest minor unit', () => {
    expect(
      priceOrderLine(
        line({ quantity: 1, unitPriceMinor: 125, discountPercentage: 10 }),
      ),
    ).toMatchObject({
      lineSubtotalMinor: 125,
      discountMinor: 13,
      vatMinor: 22,
      lineTotalMinor: 134,
    });
  });

  it('supports a zero VAT rate', () => {
    expect(priceOrderLine(line({ vatRatePercent: 0 }))).toMatchObject({
      vatMinor: 0,
      lineTotalMinor: 25_000,
    });
  });

  it('rounds half up for non-negative minor units', () => {
    expect(roundMinor(12.5)).toBe(13);
    expect(roundMinor(12.49)).toBe(12);
    expect(roundMinor(0)).toBe(0);
  });

  it('sums line values into order totals', () => {
    const items = [
      priceOrderLine(line()),
      priceOrderLine(
        line({
          productId: 'product-2',
          name: 'Aurora Smart Speaker',
          category: 'electronics',
          quantity: 1,
          unitPriceMinor: 7_999,
          discountPercentage: 25,
        }),
      ),
    ];

    expect(sumOrderTotals(items)).toEqual({
      subtotalMinor: 32_999,
      discountMinor: 2_000,
      vatMinor: 6_200,
      totalMinor: 37_199,
    });
  });

  it('returns zero totals for an empty list', () => {
    expect(sumOrderTotals([])).toEqual({
      subtotalMinor: 0,
      discountMinor: 0,
      vatMinor: 0,
      totalMinor: 0,
    });
  });
});
