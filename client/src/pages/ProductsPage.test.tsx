import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import {
  fetchProducts,
  ProductsApiError,
  type Product,
} from '../api/products'
import { fetchVatRates } from '../api/vat'

vi.mock('../api/products', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/products')>()

  return {
    ...actual,
    fetchProducts: vi.fn(),
  }
})

vi.mock('../api/vat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/vat')>()

  return {
    ...actual,
    fetchVatRates: vi.fn(),
  }
})

const products: Product[] = [
  {
    id: '1',
    name: "Emperor's Chair",
    shortDescription: 'Huge chair that will let you feel like a royal.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    prices: { gbpMinor: 12500, eurMinor: null },
  },
  {
    id: '2',
    name: 'Modular Corner Sofa',
    shortDescription: 'Five-seat modular sofa in stain-resistant boucle fabric.',
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: 'furniture',
    prices: { gbpMinor: 129900, eurMinor: 149900 },
  },
  {
    id: '3',
    name: 'Aurora Smart Speaker',
    shortDescription: 'Room-filling smart speaker with voice assistant support.',
    inStock: 10,
    allowSellingWhenOutOfStock: true,
    category: 'electronics',
    prices: { gbpMinor: 7999, eurMinor: 8999 },
  },
]

const catalogue: Product[] = [
  ...products,
  {
    id: '4',
    name: 'Nimbus Mechanical Keyboard',
    shortDescription: 'Hot-swappable mechanical keyboard with RGB backlight.',
    inStock: 0,
    allowSellingWhenOutOfStock: false,
    category: 'electronics',
    prices: { gbpMinor: 10900, eurMinor: 11900 },
  },
  {
    id: '5',
    name: 'Volt Portable Power Bank',
    shortDescription: '20,000 mAh USB-C power bank with fast charging.',
    inStock: 10,
    allowSellingWhenOutOfStock: true,
    category: 'electronics',
    prices: null,
  },
  {
    id: '6',
    name: 'Cedar Coat Stand',
    shortDescription: 'Tall cedar coat stand with six rounded pegs.',
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: 'furniture',
    prices: { gbpMinor: null, eurMinor: 5900 },
  },
]

function LocationProbe() {
  const location = useLocation()

  return (
    <div data-testid="location">{`${location.pathname}${location.search}`}</div>
  )
}

function renderProductsPage(entry = '/products') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entry]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.mocked(fetchProducts).mockResolvedValue(products)
  vi.mocked(fetchVatRates).mockResolvedValue([
    { country: 'GB', ratePercent: 20 },
    { country: 'IE', ratePercent: 23 },
  ])
})

describe('ProductsPage data loading', () => {
  it('requests only products that are available', async () => {
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')

    expect(fetchProducts).toHaveBeenCalledWith({
      signal: expect.any(AbortSignal),
      availableOnly: true,
    })
  })

  it('redirects the root route to the products page', async () => {
    renderProductsPage('/')

    expect(await screen.findByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/products$/)
  })

  it('shows the empty state when the catalogue has no products', async () => {
    vi.mocked(fetchProducts).mockResolvedValueOnce([])
    renderProductsPage()

    expect(
      await screen.findByText('No products available yet.'),
    ).toBeInTheDocument()
  })

  it('shows the error message and refetches when retrying', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockRejectedValueOnce(new ProductsApiError(503))
    renderProductsPage()

    expect(
      await screen.findByText('Could not load products.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Failed to load products (503)')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.queryByText('Could not load products.')).not.toBeInTheDocument()
  })

  it('marks out-of-stock products and hides products without a price', async () => {
    vi.mocked(fetchProducts).mockResolvedValueOnce(catalogue)
    renderProductsPage()

    expect(
      await screen.findByText('Nimbus Mechanical Keyboard'),
    ).toBeInTheDocument()
    expect(screen.getByText('Out of stock')).toBeInTheDocument()
    expect(
      screen.queryByText('Volt Portable Power Bank'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Cedar Coat Stand'),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Price on request')).not.toBeInTheDocument()
  })
})

describe('ProductsPage category filter', () => {
  it('shows every product with All selected by default', async () => {
    renderProductsPage()

    expect(await screen.findByText("Emperor's Chair")).toBeInTheDocument()
    expect(screen.getByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByText('3 products')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/products$/)
  })

  it('selects the category passed in the URL', async () => {
    renderProductsPage('/products?category=electronics')

    expect(await screen.findByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByText('1 product')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Electronics' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByText("Emperor's Chair")).not.toBeInTheDocument()
  })

  it('updates the URL when a category is selected', async () => {
    const user = userEvent.setup()
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')
    await user.click(screen.getByRole('button', { name: 'Furniture' }))

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/products?category=furniture',
    )
    expect(screen.getByText('2 products')).toBeInTheDocument()
    expect(screen.queryByText('Aurora Smart Speaker')).not.toBeInTheDocument()
  })

  it('removes the category parameter when All is selected', async () => {
    const user = userEvent.setup()
    renderProductsPage('/products?category=furniture')

    await screen.findByText("Emperor's Chair")
    await user.click(screen.getByRole('button', { name: 'All' }))

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/products$/)
    expect(await screen.findByText('Aurora Smart Speaker')).toBeInTheDocument()
  })

  it('falls back to All for an unknown category in the URL', async () => {
    renderProductsPage('/products?category=toys')

    expect(await screen.findByText('Aurora Smart Speaker')).toBeInTheDocument()
    expect(screen.getByText('3 products')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('shows a message when the category has no products', async () => {
    vi.mocked(fetchProducts).mockResolvedValueOnce(
      products.filter((product) => product.category === 'furniture'),
    )
    renderProductsPage('/products?category=electronics')

    expect(
      await screen.findByText('No products in this category.'),
    ).toBeInTheDocument()
  })
})

describe('ProductsPage country pricing', () => {
  it('shows only GBP prices when GB is selected', async () => {
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')

    expect(screen.getByText('£79.99')).toBeInTheDocument()
    expect(screen.getByText('£125.00')).toBeInTheDocument()
    expect(screen.queryByText(/€/)).not.toBeInTheDocument()
  })

  it('shows the price with and without the selected country VAT', async () => {
    const user = userEvent.setup()
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')

    expect(screen.getByText('£95.99')).toBeInTheDocument()
    expect(screen.getAllByText('incl. VAT (20%)').length).toBeGreaterThan(0)

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(screen.getByText('€110.69')).toBeInTheDocument()
    expect(screen.getAllByText('incl. VAT (23%)').length).toBeGreaterThan(0)
  })

  it('shows only EUR prices when IE is selected', async () => {
    const user = userEvent.setup()
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')
    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(screen.getByText('€89.99')).toBeInTheDocument()
    expect(screen.queryByText(/£/)).not.toBeInTheDocument()
  })

  it('hides products without a price for the selected country', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValueOnce(catalogue)
    renderProductsPage()

    expect(
      await screen.findByText('Nimbus Mechanical Keyboard'),
    ).toBeInTheDocument()
    expect(visibleProductNames()).toEqual([
      'Aurora Smart Speaker',
      "Emperor's Chair",
      'Modular Corner Sofa',
      'Nimbus Mechanical Keyboard',
    ])

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(visibleProductNames()).toEqual([
      'Aurora Smart Speaker',
      'Cedar Coat Stand',
      'Modular Corner Sofa',
      'Nimbus Mechanical Keyboard',
    ])
    expect(screen.getByText('€59.00')).toBeInTheDocument()
  })

  it('shows an empty state when no product is priced for the country', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValueOnce([products[0]])
    renderProductsPage()

    await screen.findByText("Emperor's Chair")
    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(
      screen.getByText('No products available for Ireland.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByText("Emperor's Chair"),
    ).not.toBeInTheDocument()
  })
})

function visibleProductNames() {
  return screen
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent)
}

describe('ProductsPage sorting', () => {
  it('sorts by name A-Z by default', async () => {
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')

    expect(screen.getByLabelText('Sort')).toHaveValue('name-asc')
    expect(visibleProductNames()).toEqual([
      'Aurora Smart Speaker',
      "Emperor's Chair",
      'Modular Corner Sofa',
    ])
  })

  it('selects the sorting passed in the URL', async () => {
    renderProductsPage('/products?sort=price-desc')

    await screen.findByText('Aurora Smart Speaker')

    expect(screen.getByLabelText('Sort')).toHaveValue('price-desc')
    expect(visibleProductNames()).toEqual([
      'Modular Corner Sofa',
      "Emperor's Chair",
      'Aurora Smart Speaker',
    ])
  })

  it('updates the URL when the sorting is changed', async () => {
    const user = userEvent.setup()
    renderProductsPage()

    await screen.findByText('Aurora Smart Speaker')
    await user.selectOptions(screen.getByLabelText('Sort'), 'price-asc')

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/products?sort=price-asc',
    )
    expect(visibleProductNames()).toEqual([
      'Aurora Smart Speaker',
      "Emperor's Chair",
      'Modular Corner Sofa',
    ])
  })

  it('removes the sort parameter when the default sorting is selected', async () => {
    const user = userEvent.setup()
    renderProductsPage('/products?sort=price-asc')

    await screen.findByText('Aurora Smart Speaker')
    await user.selectOptions(screen.getByLabelText('Sort'), 'name-asc')

    expect(screen.getByTestId('location')).toHaveTextContent(/^\/products$/)
  })

  it('keeps the category filter when the sorting changes', async () => {
    const user = userEvent.setup()
    renderProductsPage('/products?category=furniture&sort=name-desc')

    await screen.findByText("Emperor's Chair")
    expect(visibleProductNames()).toEqual([
      'Modular Corner Sofa',
      "Emperor's Chair",
    ])

    await user.selectOptions(screen.getByLabelText('Sort'), 'price-asc')

    expect(screen.getByTestId('location')).toHaveTextContent(
      '/products?category=furniture&sort=price-asc',
    )
    expect(visibleProductNames()).toEqual([
      "Emperor's Chair",
      'Modular Corner Sofa',
    ])
  })

  it('falls back to name A-Z for an unknown sorting in the URL', async () => {
    renderProductsPage('/products?sort=cheapest')

    await screen.findByText('Aurora Smart Speaker')

    expect(screen.getByLabelText('Sort')).toHaveValue('name-asc')
    expect(visibleProductNames()).toEqual([
      'Aurora Smart Speaker',
      "Emperor's Chair",
      'Modular Corner Sofa',
    ])
  })

  it('omits products without a price from the sorted list', async () => {
    vi.mocked(fetchProducts).mockResolvedValueOnce(catalogue)
    renderProductsPage('/products?sort=price-asc')

    await screen.findByText('Aurora Smart Speaker')

    expect(visibleProductNames()).not.toContain('Volt Portable Power Bank')
  })

  it('sorts by the price of the selected country', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchProducts).mockResolvedValueOnce([
      {
        id: '7',
        name: 'Sterling Heavy',
        shortDescription: 'Costs more in euros than in pounds.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
        prices: { gbpMinor: 6000, eurMinor: 9000 },
      },
      {
        id: '8',
        name: 'Euro Heavy',
        shortDescription: 'Costs more in pounds than in euros.',
        inStock: 10,
        allowSellingWhenOutOfStock: false,
        category: 'furniture',
        prices: { gbpMinor: 7000, eurMinor: 8000 },
      },
    ])
    renderProductsPage('/products?sort=price-asc')

    await screen.findByText('Sterling Heavy')

    expect(visibleProductNames()).toEqual(['Sterling Heavy', 'Euro Heavy'])

    await user.click(
      screen.getByRole('button', { name: 'Country: United Kingdom' }),
    )
    await user.click(screen.getByRole('option', { name: 'Ireland' }))

    expect(visibleProductNames()).toEqual(['Euro Heavy', 'Sterling Heavy'])
  })
})
