import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import {
  CustomerLoginError,
  loginCustomer,
  type Customer,
} from './api/customers'
import { createOrder, OrdersApiError } from './api/orders'
import type { Product } from './api/products'
import { fetchVatRates } from './api/vat'
import CartConfirmationDialog from './components/CartConfirmationDialog'
import CartDialog from './components/CartDialog'
import Footer from './components/Footer'
import Header from './components/Header'
import LoginDialog from './components/LoginDialog'
import { useCart } from './hooks/useCart'
import {
  findDiscountCoupon,
  getCartItemCount,
  getDiscountMinor,
} from './lib/cart'
import {
  getCountryName,
  loadStoredCountry,
  storeCountry,
  type CountryCode,
} from './lib/countries'
import { buildCreateOrderItems } from './lib/orders'
import { getPriceMinorForCountry } from './lib/products'
import {
  clearStoredCustomerEmail,
  loadStoredCustomerEmail,
  storeCustomerEmail,
} from './lib/session'
import { getVatRatePercent } from './lib/vat'
import OrderDetailPage from './pages/OrderDetailPage'
import OrdersPage from './pages/OrdersPage'
import ProductsPage from './pages/ProductsPage'

function App() {
  const [country, setCountry] = useState<CountryCode>(loadStoredCountry)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [isRestoringCustomer, setIsRestoringCustomer] = useState(
    () => loadStoredCustomerEmail() !== null,
  )
  // Why the sign-in dialog is open: the customer opened it, or they need to
  // place an order. null means it is closed.
  const [signInReason, setSignInReason] = useState<'manual' | 'order' | null>(
    null,
  )
  const isSignInForOrder = signInReason === 'order'
  const [isCartOpen, setIsCartOpen] = useState(false)
  // The applied coupon lives here so closing and reopening the cart keeps it.
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null)
  const [addedProduct, setAddedProduct] = useState<Product | null>(null)
  const [isPlacingOrder, setIsPlacingOrder] = useState(false)
  const [placeOrderError, setPlaceOrderError] = useState<string | null>(null)
  const cart = useCart()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: vatRates, isPending: isVatPending } = useQuery({
    queryKey: ['vat'],
    queryFn: ({ signal }) => fetchVatRates({ signal }),
  })
  const vatPercent = getVatRatePercent(vatRates, country)

  // The stored email is only a demo identity, not a session token. Re-check it
  // with the API so a reload keeps the customer signed in without blocking the
  // first render with a signed-out prompt.
  useEffect(() => {
    const storedEmail = loadStoredCustomerEmail()

    if (storedEmail === null) {
      return
    }

    let isCurrent = true

    void loginCustomer(storedEmail)
      .then((restoredCustomer) => {
        if (!isCurrent) {
          return
        }

        setCustomer(restoredCustomer)
        setCountry(restoredCustomer.deliveryCountry)
        storeCountry(restoredCustomer.deliveryCountry)
        setAppliedCouponCode(null)
      })
      .catch((reason: unknown) => {
        if (!isCurrent) {
          return
        }

        // A remembered email that the API no longer recognises is stale.
        if (reason instanceof CustomerLoginError && reason.status === 401) {
          clearStoredCustomerEmail()
        }
      })
      .finally(() => {
        if (isCurrent) {
          setIsRestoringCustomer(false)
        }
      })

    return () => {
      isCurrent = false
    }
  }, [])

  function changeCountry(nextCountry: CountryCode) {
    setPlaceOrderError(null)
    setCountry(nextCountry)
    storeCountry(nextCountry)
  }

  function addToCart(product: Product) {
    cart.addItem(product)
    setAddedProduct(product)
  }

  const addedCartItem = addedProduct
    ? cart.items.find((item) => item.productId === addedProduct.id)
    : undefined
  const addedProductQuantity = addedCartItem?.quantity ?? 0

  function openCart() {
    setPlaceOrderError(null)
    setIsCartOpen(true)
  }

  function openSignIn() {
    setPlaceOrderError(null)
    setSignInReason('manual')
  }

  function closeSignIn() {
    const wasForOrder = signInReason === 'order'
    setSignInReason(null)

    // The customer was sent to sign in from the cart, so take them back there.
    if (wasForOrder) {
      setIsCartOpen(true)
    }
  }

  function changeAppliedCouponCode(code: string | null) {
    setPlaceOrderError(null)
    setAppliedCouponCode(code)
  }

  function removeFromCart(productId: string) {
    setPlaceOrderError(null)
    cart.removeItem(productId)
  }

  function changeCartQuantity(productId: string, quantity: number) {
    setPlaceOrderError(null)
    cart.setQuantity(productId, quantity)
  }

  function clearCart() {
    setPlaceOrderError(null)
    setAppliedCouponCode(null)
    cart.clear()
  }

  /**
   * Places the cart as an order. The server is authoritative for prices,
   * discounts, VAT, and stock, so only product IDs and quantities are sent.
   */
  async function placeOrder() {
    // Order placement is not idempotent, so the UI prevents double submission.
    if (isPlacingOrder) {
      return
    }

    if (customer === null) {
      setIsCartOpen(false)
      setSignInReason('order')
      return
    }

    const items = buildCreateOrderItems(cart.items, country)

    if (items.length === 0) {
      setPlaceOrderError(
        `No items in your cart are available in ${getCountryName(country)}.`,
      )
      return
    }

    const coupon = appliedCouponCode
      ? findDiscountCoupon(customer.discountCoupons, appliedCouponCode)
      : null
    // Only lines that are actually part of the request count. A category coupon
    // that matches an excluded line is a no-op for this order.
    const orderedCartItems = cart.items.filter(
      (item) => getPriceMinorForCountry(item, country) !== null,
    )

    if (coupon && getDiscountMinor(orderedCartItems, country, coupon) === 0) {
      setPlaceOrderError(
        `Discount coupon ${coupon.code} gives no discount on these items.`,
      )
      return
    }

    const couponCode = coupon?.code ?? appliedCouponCode ?? undefined

    setPlaceOrderError(null)
    setIsPlacingOrder(true)

    try {
      const order = await createOrder(customer.email, {
        country,
        items,
        ...(couponCode === undefined ? {} : { couponCode }),
      })

      // The response is the authoritative order. Cache it before navigating so
      // the detail page shows exactly what the server recorded.
      queryClient.setQueryData(['order', customer.email, order.id], order)
      void queryClient.invalidateQueries({
        queryKey: ['orders', customer.email],
      })

      cart.clear()
      setAppliedCouponCode(null)
      setIsCartOpen(false)
      navigate(`/orders/${order.id}`, {
        state: { order, customerEmail: customer.email },
      })
    } catch (error) {
      if (error instanceof OrdersApiError && error.status === 401) {
        // The demo identity is no longer recognised, so ask again.
        setIsCartOpen(false)
        setSignInReason('order')
        return
      }

      setPlaceOrderError(
        error instanceof Error
          ? error.message
          : 'Could not place the order. Please try again.',
      )
    } finally {
      setIsPlacingOrder(false)
    }
  }

  function signIn(nextCustomer: Customer) {
    setPlaceOrderError(null)
    setCustomer(nextCustomer)
    storeCustomerEmail(nextCustomer.email)
    // A customer's delivery country becomes the storefront's active country.
    changeCountry(nextCustomer.deliveryCountry)
    // A coupon belongs to the customer who signed in, so start with none.
    setAppliedCouponCode(null)
    closeSignIn()
  }

  function signOut() {
    setCustomer(null)
    setSignInReason(null)
    setAppliedCouponCode(null)
    setPlaceOrderError(null)
    clearStoredCustomerEmail()
    // Order data belongs to the signed-in customer; do not leak it to the next.
    queryClient.removeQueries({ queryKey: ['orders'] })
    queryClient.removeQueries({ queryKey: ['order'] })
    queryClient.removeQueries({ queryKey: ['order-status'] })
    // The cart belongs to the signed-in shopper; don't leak it to the next one.
    cart.clear()
  }

  if (isRestoringCustomer) {
    return (
      <div className="flex min-h-screen flex-col">
        <main className="mx-auto flex w-full max-w-5xl flex-1 items-start px-4 py-8 sm:px-6">
          <p role="status" className="text-sm text-gray-500">
            Restoring your session…
          </p>
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        country={country}
        customer={customer}
        cartItemCount={getCartItemCount(cart.items)}
        onCountryChange={changeCountry}
        onOpenCart={openCart}
        onSignIn={openSignIn}
        onSignOut={signOut}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Routes>
          <Route path="/" element={<Navigate to="/products" replace />} />
          <Route
            path="/products"
            element={
              <ProductsPage
                country={country}
                vatPercent={vatPercent}
                onAddToCart={addToCart}
              />
            }
          />
          <Route
            path="/orders"
            element={<OrdersPage customer={customer} onSignIn={openSignIn} />}
          />
          <Route
            path="/orders/:orderId"
            element={
              <OrderDetailPage customer={customer} onSignIn={openSignIn} />
            }
          />
          <Route path="*" element={<Navigate to="/products" replace />} />
        </Routes>
      </main>

      <Footer />

      {signInReason !== null && (
        <LoginDialog
          message={
            isSignInForOrder ? 'Login to place the order' : undefined
          }
          onClose={closeSignIn}
          onSignedIn={signIn}
        />
      )}

      {isCartOpen && (
        <CartDialog
          items={cart.items}
          country={country}
          vatPercent={vatPercent}
          isVatPending={isVatPending}
          discountCoupons={customer?.discountCoupons}
          appliedCouponCode={appliedCouponCode}
          onAppliedCouponCodeChange={changeAppliedCouponCode}
          onClose={() => setIsCartOpen(false)}
          onRemoveItem={removeFromCart}
          onQuantityChange={changeCartQuantity}
          onClear={clearCart}
          onPlaceOrder={placeOrder}
          isPlacingOrder={isPlacingOrder}
          placeOrderError={placeOrderError}
        />
      )}

      {addedProduct && (
        <CartConfirmationDialog
          product={addedProduct}
          quantityInCart={addedProductQuantity}
          country={country}
          vatPercent={vatPercent}
          onClose={() => setAddedProduct(null)}
          onViewCart={() => {
            setAddedProduct(null)
            openCart()
          }}
        />
      )}
    </div>
  )
}

export default App
