import {
  formatOrderAmount,
  renderOrderConfirmationEmail,
  type OrderConfirmationEmailInput,
} from './order-email.js';

function input(
  overrides: Partial<OrderConfirmationEmailInput> = {},
): OrderConfirmationEmailInput {
  return {
    order: {
      id: '9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01',
      deliveryCountry: 'GB',
      currency: 'GBP',
      subtotalMinor: 10_000,
      discountMinor: 2_500,
      vatMinor: 1_500,
      totalMinor: 9_000,
      vatRatePercent: 20,
      couponCode: 'ALL25',
      couponDiscountPercentage: 25,
      createdAt: new Date('2026-01-01T12:00:00.000Z'),
      expiresAt: new Date('2026-01-01T12:10:00.000Z'),
      paidAt: new Date('2026-01-01T12:01:00.000Z'),
    },
    items: [
      {
        name: 'Ornithopter',
        category: 'electronics',
        quantity: 2,
        unitPriceMinor: 5_000,
        lineSubtotalMinor: 10_000,
        discountMinor: 2_500,
        vatRatePercent: 20,
        vatMinor: 1_500,
        lineTotalMinor: 9_000,
      },
    ],
    ...overrides,
  };
}

describe('order confirmation email', () => {
  it('formats minor units without locale-dependent separators', () => {
    expect(formatOrderAmount('GBP', 9_000)).toBe('GBP 90.00');
    expect(formatOrderAmount('EUR', 5)).toBe('EUR 0.05');
  });

  it('renders the order reference, items, coupon, VAT, and total', () => {
    const message = renderOrderConfirmationEmail(input());

    expect(message.subject).toBe(
      'Order 9f1d7c1e-4f6a-4c2b-8a3d-1a2b3c4d5e01 confirmed',
    );
    expect(message.body).toContain('2 x Ornithopter [electronics]');
    expect(message.body).toContain('Subtotal: GBP 100.00');
    expect(message.body).toContain('Discount (ALL25, 25%): GBP 25.00');
    expect(message.body).toContain('VAT (20%): GBP 15.00');
    expect(message.body).toContain('Total: GBP 90.00');
    expect(message.body).toContain('Delivery country: GB');
    expect(message.body).toContain('Paid: 2026-01-01T12:01:00.000Z');
  });

  it('omits the coupon label and category when they are absent', () => {
    const message = renderOrderConfirmationEmail(
      input({
        order: {
          ...input().order,
          couponCode: null,
          couponDiscountPercentage: null,
          discountMinor: 0,
        },
        items: [
          {
            ...input().items[0],
            category: null,
          },
        ],
      }),
    );

    expect(message.body).toContain('2 x Ornithopter\n');
    expect(message.body).not.toContain('[electronics]');
    expect(message.body).toContain('Discount: GBP 0.00');
    expect(message.body).not.toContain('ALL25');
  });

  it('renders an empty item list safely', () => {
    const message = renderOrderConfirmationEmail(input({ items: [] }));

    expect(message.body).toContain('(no items)');
  });
});
