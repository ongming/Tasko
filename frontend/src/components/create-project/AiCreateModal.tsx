import React from 'react'
import { X, Sparkles, UploadCloud, Sparkle, Loader2, AlertCircle } from 'lucide-react'

interface AiCreateModalProps {
  isOpen: boolean
  projectName: string
  aiPrompt: string
  aiUploadedFile: File | null
  isAnalyzing?: boolean
  error?: string | null
  onClose: () => void
  onProjectNameChange: (val: string) => void
  onAiPromptChange: (val: string) => void
  onFileUpload: (file: File | null) => void
  onSubmit: () => void
}

export const AiCreateModal: React.FC<AiCreateModalProps> = ({
  isOpen,
  projectName,
  aiPrompt,
  aiUploadedFile,
  isAnalyzing = false,
  error = null,
  onClose,
  onProjectNameChange,
  onAiPromptChange,
  onFileUpload,
  onSubmit,
}) => {
  if (!isOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-modal-title"
      className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        className="bg-white w-full max-w-lg rounded-xl shadow-xl shadow-slate-900/10 border border-slate-200/90 p-6 flex flex-col gap-5 animate-in zoom-in-95 duration-150 text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal AI */}
        <div className="flex items-start justify-between pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0 shadow-2xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 id="ai-modal-title" className="text-base font-bold text-slate-900 leading-snug">
                Khởi tạo dự án thông minh bằng AI
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                AI sẽ đọc tài liệu để tự động đề xuất luồng việc và các nhãn phù hợp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Đóng cửa sổ AI"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {/* Tên dự án dự kiến */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="aiProjectName" className="text-xs font-semibold text-slate-700">
              Tên dự án
            </label>
            <input
              id="aiProjectName"
              type="text"
              value={projectName}
              onChange={(e) => onProjectNameChange(e.target.value)}
              placeholder="VD: Dự án Số hóa Vận hành 2026..."
              className="w-full px-3 py-2 text-sm bg-slate-50/60 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all shadow-2xs"
            />
          </div>

          {/* Upload file tài liệu */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Tải lên tài liệu kế hoạch (.pdf, .docx, .txt, .md)
            </label>
            <div
              onClick={() => document.getElementById('ai-file-input')?.click()}
              className="border border-dashed border-slate-300 hover:border-indigo-400 rounded-lg p-4 flex flex-col items-center justify-center gap-2 cursor-pointer bg-slate-50/50 hover:bg-indigo-50/20 transition-all"
            >
              <UploadCloud className="w-5 h-5 text-slate-400" />
              <div className="text-center">
                <span className="text-xs font-semibold text-indigo-600 hover:underline">
                  {aiUploadedFile ? aiUploadedFile.name : 'Nhấn để chọn file'}
                </span>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Kéo thả hoặc duyệt file từ máy tính
                </p>
              </div>
              <input
                id="ai-file-input"
                type="file"
                className="hidden"
                accept=".pdf,.docx,.txt,.md"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    onFileUpload(e.target.files[0])
                  }
                }}
              />
            </div>
          </div>

          {/* Nhập prompt mô tả */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="aiPromptInput" className="text-xs font-semibold text-slate-700">
              Hoặc nhập tóm tắt yêu cầu dự án
            </label>
            <textarea
              id="aiPromptInput"
              rows={3}
              value={aiPrompt}
              disabled={isAnalyzing}
              onChange={(e) => onAiPromptChange(e.target.value)}
              placeholder="Mô tả mục tiêu, sản phẩm bàn giao, thời gian dự kiến..."
              className="w-full px-3 py-2 text-sm bg-slate-50/60 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all resize-none shadow-2xs disabled:opacity-60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Actions AI Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-slate-100">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={onSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] rounded-lg shadow-xs shadow-indigo-600/30 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang phân tích bằng AI...</span>
              </>
            ) : (
              <>
                <Sparkle className="w-3.5 h-3.5" />
                <span>Tiến hành phân tích & tạo</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
