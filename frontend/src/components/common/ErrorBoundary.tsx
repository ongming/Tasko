import React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface ErrorBoundaryProps {
  children: React.ReactNode
  resetKey?: string | number | null
  title?: string
  description?: string
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

/**
 * React ErrorBoundary chặn lỗi runtime không mong muốn làm sập trắng toàn ứng dụng.
 * Tự động khôi phục khi `resetKey` thay đổi (chuyển dự án / chuyển tuyến) hoặc người dùng bấm "Thử lại".
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = {
      hasError: false,
      errorMessage: null,
    }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Đã xảy ra lỗi không xác định khi hiển thị giao diện.',
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: null })
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null })
  }

  private handleReloadPage = () => {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const title = this.props.title || 'Đã xảy ra lỗi hiển thị'
    const description =
      this.props.description ||
      'Một phần giao diện gặp sự cố ngoài ý muốn. Bạn có thể thử tải lại khung này hoặc làm mới trang.'

    return (
      <div
        role="alert"
        className="w-full min-h-[260px] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white border border-rose-200/80 rounded-2xl shadow-sm p-6 text-center flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 border border-rose-200/70 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">{title}</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{description}</p>
            {this.state.errorMessage && (
              <p className="mt-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] font-mono text-slate-600 break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
            <button
              type="button"
              onClick={this.handleReloadPage}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Tải lại trang</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}

export default ErrorBoundary
