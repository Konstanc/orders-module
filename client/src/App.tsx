import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import type { Customer } from './api/customers'
import Footer from './components/Footer'
import Header from './components/Header'
import LoginDialog from './components/LoginDialog'
import ProductsPage from './pages/ProductsPage'
import {
  loadStoredCountry,
  storeCountry,
  type CountryCode,
} from './lib/countries'

function App() {
  const [country, setCountry] = useState<CountryCode>(loadStoredCountry)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [isSignInOpen, setIsSignInOpen] = useState(false)

  function changeCountry(nextCountry: CountryCode) {
    setCountry(nextCountry)
    storeCountry(nextCountry)
  }

  function signIn(nextCustomer: Customer) {
    setCustomer(nextCustomer)
    // A customer's delivery country becomes the storefront's active country.
    changeCountry(nextCustomer.deliveryCountry)
    setIsSignInOpen(false)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        country={country}
        customer={customer}
        onCountryChange={changeCountry}
        onSignIn={() => setIsSignInOpen(true)}
        onSignOut={() => setCustomer(null)}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Routes>
          <Route path="/" element={<Navigate to="/products" replace />} />
          <Route
            path="/products"
            element={<ProductsPage country={country} />}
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
    </div>
  )
}

export default App
