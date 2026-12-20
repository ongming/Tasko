import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TaskAttachmentsSection } from './TaskAttachmentsSection'
import {
  attachmentService,
  MAX_ATTACHMENT_SIZE_BYTES,
} from '@/services/attachmentService'
import { useAuthStore } from '@/stores/authStore'
import type { TaskAttachmentItem } from '@/types/collaboration'

vi.mock('@/services/attachmentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/attachmentService')>()
  return {
    ...actual,
    attachmentService: {
      getAttachments: vi.fn(),
      uploadAttachment: vi.fn(),
      deleteAttachment: vi.fn(),
    },
  }
})

const renderWithQuery = (ui: React.ReactElement) => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

function createMockFile(name: string, sizeBytes: number, type = 'application/pdf'): File {
  const file = new File(['hello'], name, { type })
  Object.defineProperty(file, 'size', { value: sizeBytes })
  return file
}

const sampleAttachments: TaskAttachmentItem[] = [
  {
    id: 'att-1',
    taskId: 'task-1',
    userId: 'user-1',
    fileName: 'mockup.png',
    fileUrl: 'https://res.cloudinary.com/demo/image/upload/mockup.png',
    publicId: 'tasko/attachments/mockup_1',
    resourceType: 'image',
    mimeType: 'image/png',
    fileSize: 204800,
    uploader: {
      id: 'user-1',
      fullName: 'Alice Developer',
      avatarUrl: null,
    },
    createdAt: '2026-11-25T11:00:00.000Z',
  },
  {
    id: 'att-2',
    taskId: 'task-1',
    userId: 'user-2',
    fileName: 'dac-ta.pdf',
    fileUrl: 'https://res.cloudinary.com/demo/raw/upload/dac-ta.pdf',
    publicId: 'tasko/attachments/dac-ta_2',
    resourceType: 'raw',
    mimeType: 'application/pdf',
    fileSize: 1572864,
    uploader: {
      id: 'user-2',
      fullName: 'Bob PM',
      avatarUrl: null,
    },
    createdAt: '2026-11-25T11:05:00.000Z',
  },
]

describe('TaskAttachmentsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: {
        id: 'user-1',
        email: 'alice@tasko.dev',
        fullName: 'Alice Developer',
        avatarUrl: null,
        isActive: true,
      },
      accessToken: 'token-123',
      isAuthenticated: true,
    })
  })

  it('hiển thị danh sách tệp đính kèm với thumbnail ảnh, dung lượng và người tải', async () => {
    vi.mocked(attachmentService.getAttachments).mockResolvedValue(sampleAttachments)

    renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

    await waitFor(() => {
      expect(screen.getByText('mockup.png')).toBeInTheDocument()
      expect(screen.getByText('dac-ta.pdf')).toBeInTheDocument()
      expect(screen.getByText('200.0 KB')).toBeInTheDocument()
      expect(screen.getByText('1.50 MB')).toBeInTheDocument()
      expect(screen.getByAltText('mockup.png')).toBeInTheDocument()
      expect(screen.getByText('Alice Developer')).toBeInTheDocument()
      expect(screen.getByText('Bob PM')).toBeInTheDocument()
    })
  })

  it('upload tệp hợp lệ gọi attachmentService.uploadAttachment', async () => {
    vi.mocked(attachmentService.getAttachments).mockResolvedValue([])
    vi.mocked(attachmentService.uploadAttachment).mockResolvedValue(sampleAttachments[0])

    renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

    await waitFor(() => {
      expect(screen.getByLabelText('Chọn tệp đính kèm')).toBeInTheDocument()
    })

    const file = createMockFile('mockup.png', 2048, 'image/png')
    const input = screen.getByLabelText('Chọn tệp đính kèm')
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => {
      expect(attachmentService.uploadAttachment).toHaveBeenCalledWith(
        'TASKO',
        'task-1',
        file,
      )
    })
  })

  it('báo lỗi trên client khi chọn tệp lớn hơn 10 MB và không gọi API', async () => {
    vi.mocked(attachmentService.getAttachments).mockResolvedValue([])

    renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

    await waitFor(() => {
      expect(screen.getByLabelText('Chọn tệp đính kèm')).toBeInTheDocument()
    })

    const hugeFile = createMockFile('video.pdf', MAX_ATTACHMENT_SIZE_BYTES + 10)
    const input = screen.getByLabelText('Chọn tệp đính kèm')
    fireEvent.change(input, { target: { files: [hugeFile] } })

    await waitFor(() => {
      expect(screen.getByText(/vượt quá giới hạn tối đa 10 MB/i)).toBeInTheDocument()
    })
    expect(attachmentService.uploadAttachment).not.toHaveBeenCalled()
  })

  it('xóa tệp đính kèm sau khi xác nhận', async () => {
    vi.mocked(attachmentService.getAttachments).mockResolvedValue(sampleAttachments)
    vi.mocked(attachmentService.deleteAttachment).mockResolvedValue(undefined)

    renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

    await waitFor(() => {
      expect(screen.getByText('mockup.png')).toBeInTheDocument()
    })

    // User-1 chỉ thấy nút xóa cho att-1 (của chính mình), không thấy cho att-2 (của Bob)
    expect(screen.getByRole('button', { name: 'Xóa tệp mockup.png' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Xóa tệp dac-ta.pdf' }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Xóa tệp mockup.png' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa tệp đính kèm' }))

    await waitFor(() => {
      expect(attachmentService.deleteAttachment).toHaveBeenCalledWith(
        'TASKO',
        'task-1',
        'att-1',
      )
    })
  })

  it('ẩn khu vực tải tệp và nút xóa khi user là VIEWER', async () => {
    vi.mocked(attachmentService.getAttachments).mockResolvedValue(sampleAttachments)

    renderWithQuery(
      <TaskAttachmentsSection projectId="TASKO" taskId="task-1" isViewer={true} />,
    )

    await waitFor(() => {
      expect(screen.getByText('mockup.png')).toBeInTheDocument()
    })

    expect(screen.queryByLabelText('Chọn tệp đính kèm')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Xóa tệp mockup.png' }),
    ).not.toBeInTheDocument()
  })

  it('tải xuống tệp raw giữ nguyên tên gốc (kể cả khi URL Cloudinary không có đuôi)', async () => {
    const rawAttachment: TaskAttachmentItem = {
      ...sampleAttachments[1],
      id: 'att-md',
      fileName: 'chức năng.md',
      fileUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/tasko/attachments/file_eebl55',
      mimeType: 'text/markdown',
    }
    vi.mocked(attachmentService.getAttachments).mockResolvedValue([rawAttachment])

    const originalFetch = globalThis.fetch
    const mockBlob = new Blob(['# hello'], { type: 'text/markdown' })
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: vi.fn().mockResolvedValue(mockBlob),
    }) as any

    const createObjectUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost/mock-id')
    const revokeObjectUrlSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => undefined)
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)

    let capturedDownload = ''
    const originalAppendChild = document.body.appendChild.bind(document.body)
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      if (node instanceof HTMLAnchorElement) {
        capturedDownload = node.download
      }
      return originalAppendChild(node)
    })

    try {
      renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

      const downloadBtn = await screen.findByRole('button', {
        name: 'Tải xuống tệp chức năng.md',
      })
      fireEvent.click(downloadBtn)

      await waitFor(() => {
        expect(globalThis.fetch).toHaveBeenCalledWith(rawAttachment.fileUrl)
        expect(clickSpy).toHaveBeenCalledTimes(1)
        expect(capturedDownload).toBe('chức năng.md')
      })
    } finally {
      globalThis.fetch = originalFetch
      createObjectUrlSpy.mockRestore()
      revokeObjectUrlSpy.mockRestore()
      clickSpy.mockRestore()
      appendSpy.mockRestore()
    }
  })

  describe('Pagination (Tải thêm tệp đính kèm)', () => {
    it('hiển thị nút Tải thêm và nối trang tiếp theo không trùng lặp', async () => {
      const getAttachmentsPaginatedMock = vi
        .fn()
        .mockResolvedValueOnce({
          data: [sampleAttachments[0]],
          meta: { total: 2, page: 1, limit: 1, totalPages: 2 },
        })
        .mockResolvedValueOnce({
          data: [sampleAttachments[1]],
          meta: { total: 2, page: 2, limit: 1, totalPages: 2 },
        })
      ;(attachmentService as any).getAttachmentsPaginated = getAttachmentsPaginatedMock

      try {
        renderWithQuery(<TaskAttachmentsSection projectId="TASKO" taskId="task-1" />)

        await waitFor(() => {
          expect(screen.getByText('mockup.png')).toBeInTheDocument()
        })

        const loadMoreBtn = screen.getByRole('button', { name: /Tải thêm/i })
        fireEvent.click(loadMoreBtn)

        await waitFor(() => {
          expect(screen.getByText('dac-ta.pdf')).toBeInTheDocument()
        })
      } finally {
        delete (attachmentService as any).getAttachmentsPaginated
      }
    })
  })
})
