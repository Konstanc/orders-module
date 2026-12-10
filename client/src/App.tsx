import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import type { Customer } from './api/customers'
import type { Product } from './api/products'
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
import ProductsPage from './pages/ProductsPage'

function App() {
  const [country, setCountry] = useState<CountryCode>(loadStoredCountry)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [isSignInOpen, setIsSignInOpen] = useState(false)
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [addedProduct, setAddedProduct] = useState<Product | null>(null)
  const cart = useCart()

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

  function signIn(nextCustomer: Customer) {
    setCustomer(nextCustomer)
    // A customer's delivery country becomes the storefront's active country.
    changeCountry(nextCustomer.deliveryCountry)
    setIsSignInOpen(false)
  }

  function signOut() {
    setCustomer(null)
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
        onSignIn={() => setIsSignInOpen(true)}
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
                onAddToCart={addToCart}
              />
            }
          />
          <Route path="*" element={<Navigate to="/products" replace />} />
        </Routes>
      </main>

      <Footer />

      {isSignInOpen && (
        <LoginDialog
          onClose={() => setIsSignInOpen(false)}
          onSignedIn={signIn}
        />
      )}

      {isCartOpen && (
        <CartDialog
          items={cart.items}
          country={country}
          onClose={() => setIsCartOpen(false)}
          onRemoveItem={cart.removeItem}
          onQuantityChange={cart.setQuantity}
          onClear={cart.clear}
        />
      )}

      {addedProduct && (
        <CartConfirmationDialog
          product={addedProduct}
          quantityInCart={addedProductQuantity}
          country={country}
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
