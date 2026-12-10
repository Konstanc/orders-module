import { beforeEach, describe, expect, it } from 'vitest'
import type { DiscountCoupon } from '../api/customers'
import type { Product } from '../api/products'
import {
  addCartItem,
  CART_STORAGE_KEY,
  findDiscountCoupon,
  getAvailableDiscountCoupons,
  getCartItemCount,
  getCartTotalMinor,
  getDiscountMinor,
  getMaxCartQuantity,
  loadStoredCart,
  MAX_CART_QUANTITY,
  removeCartItem,
  setCartItemQuantity,
  storeCart,
  type CartItem,
} from './cart'

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: '1',
    name: 'Aurora Smart Speaker',
    shortDescription: 'Room-filling smart speaker with voice assistant support.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    ...overrides,
  }
}

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: '1',
    name: 'Aurora Smart Speaker',
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
    quantity: 1,
    maxQuantity: 10,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
})

describe('getMaxCartQuantity', () => {
  it('uses the stock level when the product cannot be backordered', () => {
    expect(getMaxCartQuantity(product({ inStock: 4 }))).toBe(4)
  })

  it('returns zero when the product is out of stock and not sellable', () => {
    expect(
      getMaxCartQuantity(
        product({ inStock: 0, allowSellingWhenOutOfStock: false }),
      ),
    ).toBe(0)
  })

  it('uses the global cap when out-of-stock sales are allowed', () => {
    expect(
      getMaxCartQuantity(
        product({ inStock: 0, allowSellingWhenOutOfStock: true }),
      ),
    ).toBe(MAX_CART_QUANTITY)
  })

  it('never exceeds the global cap', () => {
    expect(getMaxCartQuantity(product({ inStock: 500 }))).toBe(
      MAX_CART_QUANTITY,
    )
  })
})

describe('addCartItem', () => {
  it('adds a product with a snapshot of its name, category, prices and stock limit', () => {
    expect(addCartItem([], product())).toEqual([item()])
  })

  it('increases the quantity of a product already in the cart', () => {
    const cart = addCartItem([item({ quantity: 2 })], product())

    expect(cart).toEqual([item({ quantity: 3 })])
  })

  it('refreshes the snapshot when the product has changed', () => {
    const cart = addCartItem(
      [item()],
      product({
        name: 'Aurora Smart Speaker Mk II',
        prices: { gbpMinor: 8999, eurMinor: 9999 },
      }),
    )

    expect(cart).toEqual([
      item({
        name: 'Aurora Smart Speaker Mk II',
        prices: { gbpMinor: 8999, eurMinor: 9999 },
        quantity: 2,
      }),
    ])
  })

  it('caps the quantity at the stock level', () => {
    const cart = addCartItem([item({ quantity: 10 })], product())

    expect(cart[0].quantity).toBe(10)
  })

  it('lowers an existing line when the stock level has dropped', () => {
    const cart = addCartItem([item({ quantity: 10 })], product({ inStock: 3 }))

    expect(cart).toEqual([item({ quantity: 3, maxQuantity: 3 })])
  })

  it('does not add a product that is out of stock and not sellable', () => {
    expect(addCartItem([], product({ inStock: 0 }))).toEqual([])
  })

  it('allows backorders up to the global cap when out-of-stock sales are allowed', () => {
    const backordered = product({
      inStock: 0,
      allowSellingWhenOutOfStock: true,
    })

    expect(addCartItem([], backordered)).toEqual([
      item({ maxQuantity: MAX_CART_QUANTITY }),
    ])
    expect(
      addCartItem(
        [
          item({
            quantity: MAX_CART_QUANTITY - 1,
            maxQuantity: MAX_CART_QUANTITY,
          }),
        ],
        backordered,
      )[0].quantity,
    ).toBe(MAX_CART_QUANTITY)
  })

  it('keeps unrelated lines untouched', () => {
    const other = item({ productId: '2', name: 'Cedar Coat Stand' })
    const cart = addCartItem([other], product())

    expect(cart).toEqual([other, item()])
  })
})

describe('setCartItemQuantity', () => {
  it('updates the quantity of one line', () => {
    expect(setCartItemQuantity([item()], '1', 4)).toEqual([
      item({ quantity: 4 }),
    ])
  })

  it('removes the line when the quantity drops below one', () => {
    expect(setCartItemQuantity([item()], '1', 0)).toEqual([])
  })

  it('caps the quantity at the line stock limit', () => {
    expect(
      setCartItemQuantity([item({ maxQuantity: 4 })], '1', 1000)[0].quantity,
    ).toBe(4)
  })

  it('caps the quantity at the global maximum for backordered lines', () => {
    expect(
      setCartItemQuantity(
        [item({ maxQuantity: MAX_CART_QUANTITY })],
        '1',
        1000,
      )[0].quantity,
    ).toBe(MAX_CART_QUANTITY)
  })
})

describe('removeCartItem', () => {
  it('removes only the requested line', () => {
    const other = item({ productId: '2', name: 'Cedar Coat Stand' })

    expect(removeCartItem([item(), other], '1')).toEqual([other])
  })
})

describe('cart totals', () => {
  it('counts every unit in the cart', () => {
    const other = item({ productId: '2', quantity: 2 })

    expect(getCartItemCount([item({ quantity: 3 }), other])).toBe(5)
    expect(getCartItemCount([])).toBe(0)
  })

  it('totals the prices of the selected country', () => {
    const cart = [item({ quantity: 2 }), item({ productId: '2', quantity: 1 })]

    expect(getCartTotalMinor(cart, 'GB')).toBe(7999 * 3)
    expect(getCartTotalMinor(cart, 'IE')).toBe(8999 * 3)
    expect(getCartTotalMinor([], 'GB')).toBe(0)
  })

  it('ignores lines without a price for the country', () => {
    const cart = [
      item(),
      item({ productId: '2', prices: { gbpMinor: 5000, eurMinor: null } }),
    ]

    expect(getCartTotalMinor(cart, 'GB')).toBe(7999 + 5000)
    expect(getCartTotalMinor(cart, 'IE')).toBe(8999)
  })

  it('is zero when no line has a price for the country', () => {
    const cart = [
      item({ prices: { gbpMinor: 5000, eurMinor: null } }),
    ]

    expect(getCartTotalMinor(cart, 'IE')).toBe(0)
  })
})

describe('discount coupons', () => {
  const allCoupon: DiscountCoupon = {
    code: 'ALL10',
    discountPercentage: 10,
    category: null,
  }
  const furnitureCoupon: DiscountCoupon = {
    code: 'FURNITURE20',
    discountPercentage: 20,
    category: 'furniture',
  }
  const cart = [
    item({ productId: '1', quantity: 2 }),
    item({
      productId: '2',
      name: 'Emperor Chair',
      category: 'furniture',
      prices: { gbpMinor: 12500, eurMinor: null },
    }),
  ]

  it('hides coupons whose discount percentage makes no sense', () => {
    const coupons: DiscountCoupon[] = [
      { ...allCoupon, code: 'ZERO', discountPercentage: 0 },
      { ...allCoupon, code: 'TOO MUCH', discountPercentage: 101 },
      { ...allCoupon, code: 'NOT A NUMBER', discountPercentage: Number.NaN },
      allCoupon,
    ]

    expect(getAvailableDiscountCoupons(coupons)).toEqual([allCoupon])
    expect(getAvailableDiscountCoupons(undefined)).toEqual([])
  })

  it('finds a usable coupon by code, ignoring case and whitespace', () => {
    const coupons = [{ ...allCoupon, code: 'all10' }, furnitureCoupon]

    expect(findDiscountCoupon(coupons, '  ALL10 ')).toMatchObject({
      code: 'all10',
    })
    expect(findDiscountCoupon(coupons, 'MISSING')).toBeNull()
    expect(findDiscountCoupon(coupons, '   ')).toBeNull()
  })

  it('applies a coupon without a category to every priced line', () => {
    expect(getDiscountMinor(cart, 'GB', allCoupon)).toBe(2850)
  })

  it('applies a category coupon only to lines in that category', () => {
    expect(getDiscountMinor(cart, 'GB', furnitureCoupon)).toBe(2500)
  })

  it('ignores lines that have no price in the selected country', () => {
    // The furniture line has no EUR price, so only the electronics line counts.
    expect(getDiscountMinor(cart, 'IE', allCoupon)).toBe(1800)
    expect(getDiscountMinor(cart, 'IE', furnitureCoupon)).toBe(0)
  })
})

describe('cart storage', () => {
  it('starts empty when nothing is stored', () => {
    expect(loadStoredCart()).toEqual([])
  })

  it('restores a stored cart', () => {
    storeCart([item({ quantity: 2 })])

    expect(loadStoredCart()).toEqual([item({ quantity: 2 })])
  })

  it('ignores malformed storage', () => {
    localStorage.setItem(CART_STORAGE_KEY, 'not json')

    expect(loadStoredCart()).toEqual([])
  })

  it('drops invalid entries but keeps valid ones', () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        item(),
        { productId: '', name: 'Missing id', prices: null, quantity: 1 },
        { productId: '2', name: '', prices: null, quantity: 1 },
        { productId: '3', name: 'Bad quantity', prices: null, quantity: 0 },
        { productId: '4', name: 'Bad prices', prices: { gbpMinor: 'x' }, quantity: 1 },
        {
          productId: '5',
          name: 'Null price',
          prices: null,
          quantity: 1,
          maxQuantity: 10,
        },
      ]),
    )

    expect(loadStoredCart()).toEqual([
      item(),
      item({
        productId: '5',
        name: 'Null price',
        category: null,
        prices: null,
      }),
    ])
  })

  it('defaults the stock limit for carts saved before stock limits existed', () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        {
          productId: '1',
          name: 'Aurora Smart Speaker',
          prices: { gbpMinor: 7999, eurMinor: 8999 },
          quantity: 2,
        },
      ]),
    )

    expect(loadStoredCart()).toEqual([
      item({ quantity: 2, maxQuantity: MAX_CART_QUANTITY, category: null }),
    ])
  })

  it('merges duplicate lines and caps their quantity', () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        item({ quantity: 10 }),
        item({ quantity: 5 }),
      ]),
    )

    expect(loadStoredCart()).toEqual([item({ quantity: 10 })])
  })

  it('uses the tightest stock limit when merging duplicate lines', () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        item({ quantity: 5, maxQuantity: 10 }),
        item({ quantity: 5, maxQuantity: 4 }),
      ]),
    )

    expect(loadStoredCart()).toEqual([item({ quantity: 4, maxQuantity: 4 })])
  })
})
