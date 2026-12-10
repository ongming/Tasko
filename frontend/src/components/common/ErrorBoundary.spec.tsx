import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function ExplodingComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Crash test runtime error')
  }
  return <div>Nội dung an toàn</div>
}

describe('ErrorBoundary', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('chặn lỗi runtime và hiển thị giao diện fallback kèm thông điệp lỗi', () => {
    render(
      <ErrorBoundary title="Lỗi khung dự án">
        <ExplodingComponent shouldThrow={true} />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Lỗi khung dự án')).toBeInTheDocument()
    expect(screen.getByText('Crash test runtime error')).toBeInTheDocument()
  })

  it('tự khôi phục khi resetKey thay đổi hoặc khi người dùng bấm Thử lại', () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="proj-a">
        <ExplodingComponent shouldThrow={true} />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('alert')).toBeInTheDocument()

    // Đổi resetKey sang dự án khác không còn lỗi -> tự reset state
    rerender(
      <ErrorBoundary resetKey="proj-b">
        <ExplodingComponent shouldThrow={false} />
      </ErrorBoundary>,
    )

    expect(screen.getByText('Nội dung an toàn')).toBeInTheDocument()

    // Kiểm tra nút Thử lại
    rerender(
      <ErrorBoundary resetKey="proj-b">
        <ExplodingComponent shouldThrow={true} />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }))
    // Sau khi bấm Thử lại với component vẫn ném lỗi -> vẫn giữ fallback không crash app
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
