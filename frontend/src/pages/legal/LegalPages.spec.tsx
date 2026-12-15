import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PrivacyPolicyPage } from './PrivacyPolicyPage'
import { TermsOfServicePage } from './TermsOfServicePage'

describe('Legal public pages', () => {
  it('renders PrivacyPolicyPage with Google OAuth disclosure and SEO metadata', () => {
    render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Chính sách bảo mật' })).toBeInTheDocument()
    expect(screen.getByText(/Google API Services User Data Policy/i)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /tasko3636@gmail\.com/i }).length).toBeGreaterThan(0)

    expect(document.title).toBe('Chính sách bảo mật — Tasko')
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://tasko.page/privacy',
    )
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'index, follow',
    )
  })

  it('renders TermsOfServicePage with canonical metadata', () => {
    render(
      <MemoryRouter>
        <TermsOfServicePage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Điều khoản dịch vụ' })).toBeInTheDocument()
    expect(document.title).toBe('Điều khoản dịch vụ — Tasko')
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://tasko.page/terms',
    )
  })
})
