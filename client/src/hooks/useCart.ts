import { useEffect, useState } from 'react'
import type { Product } from '../api/products'
import {
  addCartItem,
  loadStoredCart,
  removeCartItem,
  setCartItemQuantity,
  storeCart,
  type CartItem,
} from '../lib/cart'

/**
 * Shopping cart state, restored from and persisted to local storage. The cart
 * lives in the app rather than a route so it survives navigation, and it is
 * owned here because both the product list and the header need it.
 */
export function useCart() {
  const [items, setItems] = useState<CartItem[]>(loadStoredCart)

  useEffect(() => {
    storeCart(items)
  }, [items])

  return {
    items,
    addItem(product: Product) {
      setItems((current) => addCartItem(current, product))
    },
    removeItem(productId: string) {
      setItems((current) => removeCartItem(current, productId))
    },
    setQuantity(productId: string, quantity: number) {
      setItems((current) => setCartItemQuantity(current, productId, quantity))
    },
    clear() {
      setItems([])
    },
  }
}
