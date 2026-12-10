import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Bell,
  Clock,
  UserCheck,
  MessageSquare,
  CheckCircle2,
  CheckCheck,
  Loader2,
  Mail,
} from 'lucide-react'
import { notificationService } from '@/services/notificationService'
import { subscribeUserNotifications } from '@/lib/socket'
import { useAuthStore } from '@/stores/authStore'
import { mergeUniqueById } from '@/types/api'
import type { NotificationItem } from '@/types/notification'

function formatRelativeTime(isoDate: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000))
  if (diffSec < 60) return 'Vừa xong'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} phút trước`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours} giờ trước`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays === 1) return 'Hôm qua'
  return `${diffDays} ngày trước`
}

function getNotificationVisual(type: string) {
  switch (type) {
    case 'DUE_SOON':
      return {
        icon: Clock,
        bg: 'bg-amber-50 text-amber-600 border-amber-200/80',
      }
    case 'ASSIGNED':
      return {
        icon: UserCheck,
        bg: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
      }
    case 'COMMENTED':
      return {
        icon: MessageSquare,
        bg: 'bg-sky-50 text-sky-600 border-sky-200/80',
      }
    case 'STATUS_CHANGED':
      return {
        icon: CheckCircle2,
        bg: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
      }
    default:
      return {
        icon: Bell,
        bg: 'bg-slate-100 text-slate-600 border-slate-200/80',
      }
  }
}

export const NotificationBell: React.FC = () => {
  const navigate = useNavigate()
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()
  const accessToken = useAuthStore((s) => s.accessToken)

  const [isOpen, setIsOpen] = useState(false)
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all')
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [isCheckingDue, setIsCheckingDue] = useState(false)
  const [dueCheckStatus, setDueCheckStatus] = useState<{
    tone: 'success' | 'warning' | 'error'
    text: string
  } | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)

  const fetchNotifications = useCallback(
    async (
      showSpinner = false,
      targetPage = 1,
      mode: 'replace' | 'append' | 'refresh-head' = 'replace',
    ) => {
      try {
        if (showSpinner) {
          if (mode === 'append') setIsLoadingMore(true)
          else setIsLoading(true)
        }
        const res =
          targetPage > 1
            ? await notificationService.getNotifications({ page: targetPage, limit: 20 })
            : await notificationService.getNotifications()
        const incoming = Array.isArray(res?.items) ? res.items : []
        const nextUnread =
          typeof res?.meta?.unreadCount === 'number'
            ? res.meta.unreadCount
            : typeof res?.unreadCount === 'number'
              ? res.unreadCount
              : 0

        if (mode === 'append') {
          setItems((prev) => mergeUniqueById(prev, incoming))
          setPage(res?.meta?.page ?? targetPage)
          setTotalPages(res?.meta?.totalPages ?? 1)
        } else if (mode === 'refresh-head') {
          setItems((prev) => {
            if (prev.length === 0) return incoming
            const incomingIds = new Set(incoming.map((it) => it.id))
            const olderItems = prev.filter((it) => !incomingIds.has(it.id))
            return [...incoming, ...olderItems]
          })
          setTotalPages((prevTotal) => Math.max(prevTotal, res?.meta?.totalPages ?? 1))
        } else {
          setItems(incoming)
          setPage(res?.meta?.page ?? targetPage)
          setTotalPages(res?.meta?.totalPages ?? 1)
        }
        setUnreadCount(nextUnread)
      } catch {
        // Bỏ qua lỗi polling ngầm để không làm phiền UX
      } finally {
        if (showSpinner) {
          setIsLoading(false)
          setIsLoadingMore(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    fetchNotifications(false, 1, 'replace')
    const timer = setInterval(() => {
      fetchNotifications(false, 1, 'refresh-head')
    }, 45000)
    return () => clearInterval(timer)
  }, [fetchNotifications])

  useEffect(() => {
    if (!accessToken) return
    return subscribeUserNotifications((incoming) => {
      setItems((prev) => {
        if (prev.some((it) => it.id === incoming.id)) return prev
        return [incoming, ...prev]
      })
      if (!incoming.isRead) {
        setUnreadCount((prev) => prev + 1)
      }
    })
  }, [accessToken])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [isOpen])

  const handleToggle = () => {
    const next = !isOpen
    setIsOpen(next)
    if (next) {
      fetchNotifications(items.length === 0, 1, items.length > 0 ? 'refresh-head' : 'replace')
    }
  }

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsRead()
      setItems((prev) => prev.map((it) => ({ ...it, isRead: true })))
      setUnreadCount(0)
    } catch {
      // ignore
    }
  }

  const handleCheckDueSoon = async () => {
    if (isCheckingDue) return
    setIsCheckingDue(true)
    setDueCheckStatus(null)
    try {
      const res = await notificationService.checkDueSoon(true)
      await fetchNotifications(false, 1, 'refresh-head')
      if (res.failedEmails > 0) {
        setDueCheckStatus({
          tone: 'error',
          text: `Phát hiện ${res.checkedCount} việc đến/quá hạn, nhưng ${res.failedEmails} email gửi lỗi: ${res.errors?.[0] ?? 'Kiểm tra SMTP'}.`,
        })
      } else if (res.checkedCount === 0) {
        setDueCheckStatus({
          tone: 'warning',
          text: 'Không có công việc nào quá hạn hoặc đến hạn hôm nay/ngày mai.',
        })
      } else {
        setDueCheckStatus({
          tone: 'success',
          text: `Đã kiểm tra ${res.checkedCount} việc, gửi ${res.emailedUsers} email nhắc hạn.`,
        })
      }
    } catch (err) {
      setDueCheckStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Không thể kiểm tra nhắc hạn lúc này.',
      })
    } finally {
      setIsCheckingDue(false)
    }
  }

  const handleClickItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, isRead: true } : it)),
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
      notificationService.markAsRead(item.id).catch(() => undefined)
    }

    setIsOpen(false)

    const targetSlug = item.data?.workspaceSlug || workspaceSlug
    const targetProject = item.data?.projectKey || item.data?.projectId
    if (targetSlug && targetProject) {
      const taskQuery = item.data?.taskId ? `?taskId=${encodeURIComponent(item.data.taskId)}` : ''
      navigate(`/${targetSlug}/${targetProject}/board${taskQuery}`)
    }
  }

  const visibleItems =
    filterTab === 'unread' ? items.filter((it) => !it.isRead) : items

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        className="relative p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        title="Thông báo"
        aria-label="Xem thông báo"
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-slate-900">Thông báo</h3>
              {unreadCount > 0 && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200/70 tabular-nums">
                  {unreadCount} mới
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Đọc tất cả</span>
              </button>
            )}
          </div>

          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-1.5 bg-white">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  filterTab === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('unread')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  filterTab === 'unread'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Chưa đọc ({unreadCount})
              </button>
            </div>
            <button
              type="button"
              onClick={handleCheckDueSoon}
              disabled={isCheckingDue}
              title="Quét công việc đến/quá hạn và gửi email nhắc nhở ngay"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200/80 text-[11px] font-medium text-slate-600 hover:text-indigo-700 hover:border-indigo-200 hover:bg-indigo-50/60 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isCheckingDue ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Mail className="w-3 h-3" />
              )}
              <span>Kiểm tra hạn</span>
            </button>
          </div>

          {dueCheckStatus && (
            <div
              role="status"
              className={`px-4 py-2 text-[11px] border-b leading-snug ${
                dueCheckStatus.tone === 'error'
                  ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                  : dueCheckStatus.tone === 'warning'
                    ? 'bg-amber-50 text-amber-800 border-amber-200/80'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
              }`}
            >
              {dueCheckStatus.text}
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {isLoading && items.length === 0 ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Đang tải thông báo...</span>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                {filterTab === 'unread'
                  ? 'Bạn đã đọc hết tất cả thông báo.'
                  : 'Chưa có thông báo nào.'}
              </div>
            ) : (
              visibleItems.map((item) => {
                const visual = getNotificationVisual(item.type)
                const IconComponent = visual.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleClickItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                      item.isRead ? 'bg-white' : 'bg-indigo-50/30'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${visual.bg}`}
                    >
                      <IconComponent className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {item.title}
                        </span>
                        {!item.isRead && (
                          <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-relaxed">
                        {item.message}
                      </p>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                  </button>
                )
              })
            )}

            {page < totalPages && (
              <div className="p-2.5 text-center bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => fetchNotifications(true, page + 1, 'append')}
                  disabled={isLoadingMore}
                  className="w-full py-1.5 px-3 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 border border-indigo-200/70 disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {isLoadingMore ? 'Đang tải...' : 'Xem thêm'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
