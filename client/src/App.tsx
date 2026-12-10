import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Footer from './components/Footer'
import Header from './components/Header'
import ProductsPage from './pages/ProductsPage'
import {
  loadStoredCountry,
  storeCountry,
  type CountryCode,
} from './lib/countries'

function App() {
  const [country, setCountry] = useState<CountryCode>(loadStoredCountry)

  function changeCountry(nextCountry: CountryCode) {
    setCountry(nextCountry)
    storeCountry(nextCountry)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header country={country} onCountryChange={changeCountry} />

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
    </div>
  )
}

export default App
