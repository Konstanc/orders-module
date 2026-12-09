import Footer from './components/Footer'
import Header from './components/Header'

function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {/* Page content will be rendered here. */}
      </main>

      <Footer />
    </div>
  )
}

export default App
