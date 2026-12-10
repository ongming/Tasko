import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  MessageSquare,
  Send,
  Pencil,
  Trash2,
  Loader2,
  AlertTriangle,
  Check,
  X,
} from 'lucide-react'
import { commentService } from '@/services/commentService'
import { useAuthStore } from '@/stores/authStore'
import { useProjectRealtime } from '@/hooks/useProjectRealtime'
import { mergeUniqueById, normalizePaginatedPayload } from '@/types/api'
import { UserAvatar } from '@/components/ui/UserAvatar'
import type { TaskCommentItem } from '@/types/collaboration'

export interface CommentMentionMember {
  id?: string
  userId?: string
  user?: {
    id?: string
    fullName?: string
    email?: string
    avatarUrl?: string | null
  }
}

export interface TaskCommentsSectionProps {
  projectId: string
  taskId: string
  isViewer?: boolean
  canModerateComments?: boolean
  members?: CommentMentionMember[]
}

function escapeRegExp(val: string): string {
  return val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function renderCommentWithMentions(content: string, memberNames: string[]): React.ReactNode {
  const uniqueNames = Array.from(new Set(memberNames.filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  )
  if (uniqueNames.length === 0) {
    return content
  }
  const pattern = new RegExp(`(@(?:${uniqueNames.map(escapeRegExp).join('|')}))(?=\\s|$|[.,!?:;])`, 'g')
  const parts = content.split(pattern)
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <span
        key={idx}
        className="font-semibold text-indigo-700 bg-indigo-50 px-1 py-0.5 rounded"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  )
}

function formatCommentTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return isoDate
  }
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || '?').trim()
  return source.slice(0, 1).toUpperCase()
}

export const TaskCommentsSection: React.FC<TaskCommentsSectionProps> = ({
  projectId,
  taskId,
  isViewer = false,
  canModerateComments = false,
  members = [],
}) => {
  const currentUser = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [newContent, setNewContent] = useState('')
  const [mentionQuery, setMentionQuery] = useState<{
    query: string
    startIndex: number
    endIndex: number
  } | null>(null)
  const [activeMentionIndex, setActiveMentionIndex] = useState(0)
  const [selectedMentions, setSelectedMentions] = useState<Record<string, string>>({})
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null)
  const [editingContent, setEditingContent] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [olderComments, setOlderComments] = useState<TaskCommentItem[]>([])
  const [loadedPage, setLoadedPage] = useState(1)
  const [isLoadingMore, setIsLoadingMore] = useState(false)

  const queryKey = ['task-comments', projectId, taskId] as const

  useEffect(() => {
    setOlderComments([])
    setLoadedPage(1)
  }, [projectId, taskId])

  useProjectRealtime(projectId, {
    onCommentChange: (payload) => {
      if (payload.taskId === taskId) {
        queryClient.invalidateQueries({ queryKey })
      }
    },
  })

  const {
    data: firstPageData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: async () => {
      if (typeof commentService.getCommentsPaginated === 'function') {
        return commentService.getCommentsPaginated(projectId, taskId, {
          page: 1,
          limit: 20,
          sortOrder: 'DESC',
        })
      }
      const list = await commentService.getComments(projectId, taskId)
      return normalizePaginatedPayload(list, 20)
    },
    enabled: Boolean(projectId && taskId),
  })

  const comments = mergeUniqueById(firstPageData?.data || [], olderComments)
  const totalComments = firstPageData?.meta?.total ?? comments.length
  const totalPages = firstPageData?.meta?.totalPages ?? 1

  const handleLoadMoreComments = async () => {
    if (isLoadingMore || loadedPage >= totalPages) return
    if (typeof commentService.getCommentsPaginated !== 'function') return
    try {
      setIsLoadingMore(true)
      const nextPage = loadedPage + 1
      const res = await commentService.getCommentsPaginated(projectId, taskId, {
        page: nextPage,
        limit: 20,
        sortOrder: 'DESC',
      })
      setOlderComments((prev) => mergeUniqueById(prev, res.data))
      setLoadedPage(res.meta?.page ?? nextPage)
    } catch (err: any) {
      setActionError(err?.message || 'Không thể tải thêm bình luận cũ hơn')
    } finally {
      setIsLoadingMore(false)
    }
  }

  const mentionCandidates = useMemo(() => {
    const seen = new Set<string>()
    return members
      .map((m) => {
        const id = m.userId || m.user?.id || m.id || ''
        const fullName = (m.user?.fullName || m.user?.email || '').trim()
        return {
          id,
          fullName,
          email: m.user?.email || '',
          avatarUrl: m.user?.avatarUrl ?? null,
        }
      })
      .filter((m) => {
        if (!m.id || !m.fullName || m.id === currentUser?.id || seen.has(m.id)) return false
        seen.add(m.id)
        return true
      })
  }, [members, currentUser?.id])

  const filteredMentions = useMemo(() => {
    if (!mentionQuery) return []
    const q = mentionQuery.query.toLowerCase()
    return mentionCandidates
      .filter(
        (m) =>
          m.fullName.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
      )
      .slice(0, 6)
  }, [mentionCandidates, mentionQuery])

  const createMutation = useMutation({
    mutationFn: ({
      content,
      mentionedUserIds,
    }: {
      content: string
      mentionedUserIds?: string[]
    }) =>
      commentService.createComment(
        projectId,
        taskId,
        mentionedUserIds && mentionedUserIds.length > 0
          ? { content, mentionedUserIds }
          : { content },
      ),
    onSuccess: async () => {
      setNewContent('')
      setSelectedMentions({})
      setMentionQuery(null)
      setActionError(null)
      await queryClient.invalidateQueries({ queryKey })
    },
    onError: (err: Error) => {
      setActionError(err.message || 'Không thể gửi bình luận')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ commentId, content }: { commentId: string; content: string }) =>
      commentService.updateComment(projectId, taskId, commentId, { content }),
    onSuccess: async () => {
      setEditingCommentId(null)
      setEditingContent('')
      setActionError(null)
      await queryClient.invalidateQueries({ queryKey })
    },
    onError: (err: Error) => {
      setActionError(err.message || 'Không thể cập nhật bình luận')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) =>
      commentService.deleteComment(projectId, taskId, commentId),
    onSuccess: async () => {
      setConfirmDeleteId(null)
      setActionError(null)
      await queryClient.invalidateQueries({ queryKey })
    },
    onError: (err: Error) => {
      setActionError(err.message || 'Không thể xóa bình luận')
    },
  })

  const handleInsertMention = (member: { id: string; fullName: string }) => {
    if (!mentionQuery) return
    const before = newContent.slice(0, mentionQuery.startIndex)
    const after = newContent.slice(mentionQuery.endIndex)
    const inserted = `@${member.fullName} `
    const nextValue = `${before}${inserted}${after}`
    setNewContent(nextValue)
    setSelectedMentions((prev) => ({ ...prev, [member.fullName]: member.id }))
    setMentionQuery(null)
    setActiveMentionIndex(0)

    const nextCaret = before.length + inserted.length
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(nextCaret, nextCaret)
      }
    })
  }

  const handleSubmitNew = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmed = newContent.trim()
    if (!trimmed || createMutation.isPending) return
    const mentionedUserIds = Array.from(
      new Set(
        Object.entries(selectedMentions)
          .filter(([name]) => trimmed.includes(`@${name}`))
          .map(([, id]) => id),
      ),
    )
    createMutation.mutate({ content: trimmed, mentionedUserIds })
  }

  const handleStartEdit = (comment: TaskCommentItem) => {
    setConfirmDeleteId(null)
    setActionError(null)
    setEditingCommentId(comment.id)
    setEditingContent(comment.content)
  }

  const handleCancelEdit = () => {
    setEditingCommentId(null)
    setEditingContent('')
  }

  const handleSaveEdit = (commentId: string) => {
    const trimmed = editingContent.trim()
    if (!trimmed || updateMutation.isPending) return
    updateMutation.mutate({ commentId, content: trimmed })
  }

  const handleConfirmDelete = (commentId: string) => {
    if (deleteMutation.isPending) return
    deleteMutation.mutate(commentId)
  }

  return (
    <div className="space-y-3 pt-4 border-t border-slate-100">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
          <h3 className="text-xs font-bold text-slate-900">Bình luận</h3>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
            {totalComments}
          </span>
        </div>
      </div>

      {/* Phương án 1: Khung nhập bình luận mới đặt ở trên đầu (ẩn với VIEWER) */}
      {!isViewer && (
        <form onSubmit={handleSubmitNew} className="space-y-2 pt-1 relative">
          <textarea
            ref={textareaRef}
            rows={3}
            value={newContent}
            onChange={(e) => {
              const val = e.target.value
              setNewContent(val)
              if (mentionCandidates.length === 0) {
                setMentionQuery(null)
                return
              }
              const caret = e.target.selectionStart ?? val.length
              const beforeCaret = val.slice(0, caret)
              const match = beforeCaret.match(/(?:^|\s)@([^\s@\n]*)$/)
              if (match) {
                const startIndex = caret - match[1].length - 1
                setMentionQuery({
                  query: match[1],
                  startIndex,
                  endIndex: caret,
                })
                setActiveMentionIndex(0)
              } else {
                setMentionQuery(null)
              }
            }}
            onKeyDown={(e) => {
              if (mentionQuery && filteredMentions.length > 0) {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActiveMentionIndex((prev) => (prev + 1) % filteredMentions.length)
                  return
                }
                if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActiveMentionIndex(
                    (prev) => (prev - 1 + filteredMentions.length) % filteredMentions.length,
                  )
                  return
                }
                if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault()
                  handleInsertMention(filteredMentions[activeMentionIndex] ?? filteredMentions[0])
                  return
                }
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setMentionQuery(null)
                  return
                }
              }
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                handleSubmitNew()
              }
            }}
            placeholder="Viết bình luận... Gõ @ để nhắc thành viên (Ctrl+Enter để gửi)"
            className="w-full text-xs p-3 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 text-slate-800 resize-y transition-colors"
          />

          {mentionQuery && filteredMentions.length > 0 && (
            <div
              role="listbox"
              aria-label="Gợi ý thành viên nhắc đến"
              className="w-full bg-white border border-slate-200/80 rounded-xl shadow-lg shadow-slate-900/5 p-1 max-h-44 overflow-y-auto z-20"
            >
              {filteredMentions.map((member, idx) => (
                <button
                  key={member.id}
                  type="button"
                  role="option"
                  aria-selected={idx === activeMentionIndex}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    handleInsertMention(member)
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    idx === activeMentionIndex
                      ? 'bg-indigo-50 text-indigo-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <UserAvatar
                    src={member.avatarUrl}
                    name={member.fullName}
                    className="w-5 h-5"
                    fallbackClassName="bg-indigo-600 text-white text-[9px] font-bold"
                  />
                  <span className="font-semibold truncate">{member.fullName}</span>
                  {member.email && (
                    <span className="text-[11px] text-slate-400 truncate ml-auto">
                      {member.email}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Ctrl + Enter để gửi nhanh
            </span>
            <button
              type="submit"
              disabled={!newContent.trim() || createMutation.isPending}
              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-2xs disabled:opacity-50 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {createMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Gửi</span>
            </button>
          </div>
        </form>
      )}

      {actionError && (
        <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-100 text-rose-700 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
            <span className="truncate">{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 hover:text-rose-800 cursor-pointer shrink-0"
            aria-label="Đóng thông báo lỗi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Danh sách bình luận */}
      {isLoading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Đang tải bình luận...</span>
        </div>
      ) : isError ? (
        <div className="p-3.5 rounded-xl border border-rose-100 bg-rose-50/60 text-xs text-rose-700 flex items-center justify-between gap-2">
          <span>
            {(error as Error)?.message || 'Không thể tải danh sách bình luận.'}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 cursor-pointer shrink-0"
          >
            Thử lại
          </button>
        </div>
      ) : comments.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-center text-xs text-slate-400 italic">
          Chưa có bình luận nào. Hãy bắt đầu thảo luận cho công việc này.
        </div>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => {
            const isAuthor = Boolean(currentUser?.id && comment.userId === currentUser.id)
            const canEdit = !isViewer && isAuthor
            const canDelete = !isViewer && Boolean(currentUser?.id) && (isAuthor || canModerateComments)
            const isEditing = editingCommentId === comment.id
            const isConfirmingDelete = confirmDeleteId === comment.id
            const authorName =
              comment.author?.fullName || comment.author?.email || 'Người dùng đã xóa'

            return (
              <div
                key={comment.id}
                className="p-3.5 rounded-xl border border-slate-200/80 bg-white shadow-2xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {comment.author?.avatarUrl ? (
                      <img
                        src={comment.author.avatarUrl}
                        alt={authorName}
                        className="w-6 h-6 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {getInitials(comment.author?.fullName, comment.author?.email)}
                      </div>
                    )}
                    <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {authorName}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatCommentTime(comment.createdAt)}
                      </span>
                      {comment.isEdited && (
                        <span className="text-[10px] italic text-slate-400">
                          Đã chỉnh sửa
                        </span>
                      )}
                    </div>
                  </div>

                  {(canEdit || canDelete) && !isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-0.5">
                          <span className="text-[11px] text-rose-700 font-medium">Xóa?</span>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(comment.id)}
                            disabled={deleteMutation.isPending}
                            className="p-0.5 text-rose-600 hover:text-rose-800 cursor-pointer"
                            aria-label="Xác nhận xóa bình luận"
                            title="Xác nhận xóa"
                          >
                            {deleteMutation.isPending ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-0.5 text-slate-500 hover:text-slate-700 cursor-pointer"
                            aria-label="Hủy xóa bình luận"
                            title="Hủy"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleStartEdit(comment)}
                              className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                              aria-label="Sửa bình luận"
                              title="Chỉnh sửa"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(comment.id)}
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              aria-label="Xóa bình luận"
                              title="Xóa"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    <textarea
                      rows={3}
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault()
                          handleSaveEdit(comment.id)
                        } else if (e.key === 'Escape') {
                          e.preventDefault()
                          handleCancelEdit()
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-indigo-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-100 text-slate-800 bg-white resize-y"
                      aria-label="Chỉnh sửa nội dung bình luận"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(comment.id)}
                        disabled={!editingContent.trim() || updateMutation.isPending}
                        className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                      >
                        {updateMutation.isPending && (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        )}
                        <span>Lưu</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words pl-8">
                    {renderCommentWithMentions(
                      comment.content,
                      mentionCandidates.map((m) => m.fullName),
                    )}
                  </p>
                )}
              </div>
            )
          })}

          {loadedPage < totalPages && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={handleLoadMoreComments}
                disabled={isLoadingMore}
                className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200/80 disabled:opacity-50 cursor-pointer transition-colors"
              >
                {isLoadingMore ? 'Đang tải bình luận cũ hơn...' : 'Tải thêm bình luận cũ hơn'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default TaskCommentsSection
