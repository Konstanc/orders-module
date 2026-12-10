import type { DiscountCoupon } from '../api/customers'
import type { Category, Product, ProductPrices } from '../api/products'
import type { CountryCode } from './countries'
import { getPriceMinorForCountry, isProductCategory } from './products'

/**
 * A cart line keeps a snapshot of what the shopper added, so the cart can be
 * shown without loading the catalogue again and survives a product being
 * removed from it. Prices are kept in both currencies, so switching country
 * still shows the right amount.
 *
 * `maxQuantity` is the most the shopper may have of this product: the stock
 * level, or the global cap when the store allows ordering out-of-stock items.
 */
export type CartItem = {
  productId: string
  name: string
  /**
   * Snapshot of the product category, used to match category coupons. Carts
   * saved before categories were snapshotted may not have one.
   */
  category?: Category | null
  prices: ProductPrices | null
  quantity: number
  maxQuantity: number
}

export const CART_STORAGE_KEY = 'orders-module.cart'
export const MAX_CART_QUANTITY = 99

/** How many units of a product the store lets one shopper buy. */
export function getMaxCartQuantity(
  product: Pick<Product, 'inStock' | 'allowSellingWhenOutOfStock'>,
): number {
  if (product.allowSellingWhenOutOfStock) {
    return MAX_CART_QUANTITY
  }

  const inStock = Number.isFinite(product.inStock)
    ? Math.max(0, Math.trunc(product.inStock))
    : 0

  return Math.min(MAX_CART_QUANTITY, inStock)
}

function clampQuantity(
  quantity: number,
  maxQuantity = MAX_CART_QUANTITY,
): number {
  const ceiling = Math.max(
    1,
    Math.min(
      MAX_CART_QUANTITY,
      Number.isFinite(maxQuantity)
        ? Math.trunc(maxQuantity)
        : MAX_CART_QUANTITY,
    ),
  )

  if (!Number.isFinite(quantity)) {
    return 1
  }

  return Math.min(ceiling, Math.max(1, Math.trunc(quantity)))
}

/** Adds a product, merging it with an existing line for the same product. */
export function addCartItem(
  items: readonly CartItem[],
  product: Product,
  quantity = 1,
): CartItem[] {
  const maxQuantity = getMaxCartQuantity(product)

  // Nothing in stock and no backorders allowed: the product cannot be bought.
  if (maxQuantity < 1) {
    return items.slice()
  }

  const existing = items.find((item) => item.productId === product.id)

  if (!existing) {
    return [
      ...items,
      {
        productId: product.id,
        name: product.name,
        category: product.category,
        prices: product.prices,
        quantity: clampQuantity(quantity, maxQuantity),
        maxQuantity,
      },
    ]
  }

  return items.map((item) =>
    item.productId === product.id
      ? {
          // Refresh the snapshot: the product may have changed since it was
          // added (for example its name, price or stock level).
          productId: product.id,
          name: product.name,
          category: product.category,
          prices: product.prices,
          quantity: clampQuantity(item.quantity + quantity, maxQuantity),
          maxQuantity,
        }
      : item,
  )
}

/** Sets a line quantity; a quantity below one removes the line. */
export function setCartItemQuantity(
  items: readonly CartItem[],
  productId: string,
  quantity: number,
): CartItem[] {
  if (quantity < 1) {
    return removeCartItem(items, productId)
  }

  return items.map((item) =>
    item.productId === productId
      ? { ...item, quantity: clampQuantity(quantity, item.maxQuantity) }
      : item,
  )
}

export function removeCartItem(
  items: readonly CartItem[],
  productId: string,
): CartItem[] {
  return items.filter((item) => item.productId !== productId)
}

/** Number of units in the cart, including multiple units of one product. */
export function getCartItemCount(items: readonly CartItem[]): number {
  return items.reduce((count, item) => count + item.quantity, 0)
}

/**
 * Cart total in the selected country's currency. Lines without a price for
 * that country are ignored, so the total only counts what can be bought there.
 */
export function getCartTotalMinor(
  items: readonly CartItem[],
  country: CountryCode,
): number {
  let total = 0

  for (const item of items) {
    const unitPrice = getPriceMinorForCountry(item, country)

    if (unitPrice !== null) {
      total += unitPrice * item.quantity
    }
  }

  return total
}

/** A coupon is usable when its discount percentage makes sense. */
export function isUsableDiscountCoupon(coupon: DiscountCoupon): boolean {
  return (
    Number.isFinite(coupon.discountPercentage) &&
    coupon.discountPercentage > 0 &&
    coupon.discountPercentage <= 100
  )
}

/** Coupons the customer can show and apply in the cart. */
export function getAvailableDiscountCoupons(
  coupons: readonly DiscountCoupon[] | undefined,
): DiscountCoupon[] {
  return (coupons ?? []).filter(isUsableDiscountCoupon)
}

/** Finds a usable coupon by code, ignoring case and surrounding whitespace. */
export function findDiscountCoupon(
  coupons: readonly DiscountCoupon[] | undefined,
  code: string,
): DiscountCoupon | null {
  const normalizedCode = code.trim().toLowerCase()

  if (normalizedCode === '') {
    return null
  }

  return (
    getAvailableDiscountCoupons(coupons).find(
      (coupon) => coupon.code.trim().toLowerCase() === normalizedCode,
    ) ?? null
  )
}

/** Discount for one cart line, or zero when the coupon does not apply to it. */
export function getItemDiscountMinor(
  item: CartItem,
  country: CountryCode,
  coupon: Pick<DiscountCoupon, 'category' | 'discountPercentage'>,
): number {
  if (coupon.category !== null && item.category !== coupon.category) {
    return 0
  }

  const unitPrice = getPriceMinorForCountry(item, country)

  if (unitPrice === null) {
    return 0
  }

  return Math.round(
    (unitPrice * item.quantity * coupon.discountPercentage) / 100,
  )
}

/**
 * Discount amount in minor units, rounded to the nearest minor unit. Summing
 * the line discounts keeps the total consistent with the amounts shown on the
 * discounted products.
 */
export function getDiscountMinor(
  items: readonly CartItem[],
  country: CountryCode,
  coupon: Pick<DiscountCoupon, 'category' | 'discountPercentage'>,
): number {
  return items.reduce(
    (total, item) => total + getItemDiscountMinor(item, country, coupon),
    0,
  )
}

/** Restores the cart saved in this browser, ignoring anything malformed. */
export function loadStoredCart(): CartItem[] {
  try {
    const stored = localStorage.getItem(CART_STORAGE_KEY)

    if (!stored) {
      return []
    }

    const parsed: unknown = JSON.parse(stored)

    if (!Array.isArray(parsed)) {
      return []
    }

    const items: CartItem[] = []

    for (const value of parsed) {
      const item = parseCartItem(value)

      if (!item) {
        continue
      }

      const existing = items.find(
        (candidate) => candidate.productId === item.productId,
      )

      if (existing) {
        existing.maxQuantity = Math.min(
          existing.maxQuantity,
          item.maxQuantity,
        )
        existing.quantity = clampQuantity(
          existing.quantity + item.quantity,
          existing.maxQuantity,
        )
      } else {
        items.push(item)
      }
    }

    return items
  } catch {
    // Storage may be unavailable or hold invalid JSON; start empty instead.
    return []
  }
}

export function storeCart(items: readonly CartItem[]): void {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Persisting the cart is a convenience, not a requirement.
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isPrice(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value >= 0)
  )
}

function parsePrices(value: unknown): ProductPrices | null | undefined {
  if (value === null) {
    return null
  }

  if (!isRecord(value)) {
    return undefined
  }

  const { gbpMinor, eurMinor } = value

  if (!isPrice(gbpMinor) || !isPrice(eurMinor)) {
    return undefined
  }

  return { gbpMinor, eurMinor }
}

function parseMaxQuantity(value: unknown): number {
  // Carts saved before stock limits existed carry no maximum; keep them with
  // the global cap until the product is added again.
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return MAX_CART_QUANTITY
  }

  return clampQuantity(value)
}

function parseCategory(value: unknown): Category | null {
  // Carts saved before categories were snapshotted have no category. They can
  // still be bought, but only coupons without a category apply to them.
  return isProductCategory(value) ? value : null
}

function parseCartItem(value: unknown): CartItem | null {
  if (!isRecord(value)) {
    return null
  }

  const { productId, name, category, prices, quantity, maxQuantity } = value

  if (
    typeof productId !== 'string' ||
    productId === '' ||
    typeof name !== 'string' ||
    name === '' ||
    typeof quantity !== 'number' ||
    !Number.isInteger(quantity) ||
    quantity < 1
  ) {
    return null
  }

  const parsedPrices = parsePrices(prices)

  if (parsedPrices === undefined) {
    return null
  }

  const parsedMaxQuantity = parseMaxQuantity(maxQuantity)

  return {
    productId,
    name,
    category: parseCategory(category),
    prices: parsedPrices,
    quantity: clampQuantity(quantity, parsedMaxQuantity),
    maxQuantity: parsedMaxQuantity,
  }
}
