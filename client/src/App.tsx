import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import type { Customer } from './api/customers'
import type { Product } from './api/products'
import { fetchVatRates } from './api/vat'
import CartConfirmationDialog from './components/CartConfirmationDialog'
import CartDialog from './components/CartDialog'
import Footer from './components/Footer'
import Header from './components/Header'
import LoginDialog from './components/LoginDialog'
import { useCart } from './hooks/useCart'
import { getCartItemCount } from './lib/cart'
import {
  loadStoredCountry,
  storeCountry,
  type CountryCode,
} from './lib/countries'
import { getVatRatePercent } from './lib/vat'
import ProductsPage from './pages/ProductsPage'

function App() {
  const [country, setCountry] = useState<CountryCode>(loadStoredCountry)
  const [customer, setCustomer] = useState<Customer | null>(null)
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
  const cart = useCart()
  const { data: vatRates, isPending: isVatPending } = useQuery({
    queryKey: ['vat'],
    queryFn: ({ signal }) => fetchVatRates({ signal }),
  })
  const vatPercent = getVatRatePercent(vatRates, country)

  function changeCountry(nextCountry: CountryCode) {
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

  function openSignIn() {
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

  function placeOrder() {
    if (customer === null) {
      setIsCartOpen(false)
      setSignInReason('order')
      return
    }

    // Placing the order is not implemented yet. When it is, send the applied
    // coupon code (`appliedCouponCode`) and let the server validate it and
    // recalculate the total: the amounts shown in the cart are display only.
  }

  function signIn(nextCustomer: Customer) {
    setCustomer(nextCustomer)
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
    // The cart belongs to the signed-in shopper; don't leak it to the next one.
    cart.clear()
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        country={country}
        customer={customer}
        cartItemCount={getCartItemCount(cart.items)}
        onCountryChange={changeCountry}
        onOpenCart={() => setIsCartOpen(true)}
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
          onAppliedCouponCodeChange={setAppliedCouponCode}
          onClose={() => setIsCartOpen(false)}
          onRemoveItem={cart.removeItem}
          onQuantityChange={cart.setQuantity}
          onClear={() => {
            cart.clear()
            setAppliedCouponCode(null)
          }}
          onPlaceOrder={placeOrder}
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
            setIsCartOpen(true)
          }}
        />
      )}
    </div>
  )
}

export default App
