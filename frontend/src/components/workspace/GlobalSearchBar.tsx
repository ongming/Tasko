import React, { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Search, FolderKanban, Loader2, X } from 'lucide-react'
import { workspaceService } from '@/services/workspaceService'
import { WorkTypeIcon } from '@/components/project/WorkTypeIcon'
import type { WorkspaceSearchResult } from '@/types/workspace'

interface SearchSelectableOption {
  kind: 'task' | 'project' | 'member'
  key: string
  path: string
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Chủ sở hữu',
  ADMIN: 'Quản trị',
  MEMBER: 'Thành viên',
  VIEWER: 'Chỉ xem',
}

export const GlobalSearchBar: React.FC = () => {
  const navigate = useNavigate()
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()

  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [results, setResults] = useState<WorkspaceSearchResult>({
    projects: [],
    tasks: [],
    members: [],
  })
  const [activeIndex, setActiveIndex] = useState(-1)

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const fallbackSlug = workspaceSlug || 'workspace'

  // Bắt phím tắt Ctrl + K / Cmd + K
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        if (query.trim()) {
          setIsOpen(true)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [query])

  // Đóng popup khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Debounce 250ms gọi API tìm kiếm trên toàn bộ các Workspace user tham gia
  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setResults({ projects: [], tasks: [], members: [] })
      setIsLoading(false)
      setActiveIndex(-1)
      return
    }

    let cancelled = false
    setIsLoading(true)

    const timer = setTimeout(async () => {
      try {
        const data = await workspaceService.searchGlobal(trimmed)
        if (!cancelled) {
          setResults({
            projects: Array.isArray(data?.projects) ? data.projects : [],
            tasks: Array.isArray(data?.tasks) ? data.tasks : [],
            members: Array.isArray(data?.members) ? data.members : [],
          })
          setActiveIndex(0)
        }
      } catch {
        if (!cancelled) {
          setResults({ projects: [], tasks: [], members: [] })
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  const flatOptions = useMemo<SearchSelectableOption[]>(() => {
    const list: SearchSelectableOption[] = []
    for (const t of results.tasks) {
      const slug = t.workspaceSlug || fallbackSlug
      list.push({
        kind: 'task',
        key: `task-${t.id}`,
        path: `/${slug}/${t.projectKey}/board?taskId=${t.id}`,
      })
    }
    for (const p of results.projects) {
      const slug = p.workspaceSlug || fallbackSlug
      list.push({
        kind: 'project',
        key: `project-${p.id}`,
        path: `/${slug}/${p.key}/board`,
      })
    }
    for (const m of results.members) {
      const slug = m.workspaceSlug || fallbackSlug
      list.push({
        kind: 'member',
        key: `member-${m.userId}`,
        path: `/${slug}/settings`,
      })
    }
    return list
  }, [results, fallbackSlug])

  const handleSelectPath = (path: string) => {
    setIsOpen(false)
    setQuery('')
    navigate(path)
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false)
      inputRef.current?.blur()
      return
    }

    if (!isOpen || flatOptions.length === 0) return

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % flatOptions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? flatOptions.length - 1 : prev - 1))
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatOptions[activeIndex]) {
      e.preventDefault()
      handleSelectPath(flatOptions[activeIndex].path)
    }
  }

  const totalResults =
    results.tasks.length + results.projects.length + results.members.length

  const getOptionIndex = (key: string) =>
    flatOptions.findIndex((opt) => opt.key === key)

  return (
    <div ref={containerRef} className="relative w-full">
      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => {
          const val = e.target.value
          setQuery(val)
          setIsOpen(Boolean(val.trim()))
        }}
        onFocus={() => {
          if (query.trim()) setIsOpen(true)
        }}
        onKeyDown={handleInputKeyDown}
        placeholder="Tìm kiếm công việc, dự án, thành viên... (Ctrl + K)"
        aria-label="Tìm kiếm toàn hệ thống"
        className="w-full h-9 pl-9 pr-16 bg-slate-100/80 hover:bg-slate-100 focus:bg-white border border-slate-200/90 rounded-lg text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition-all"
      />

      {query ? (
        <button
          type="button"
          onClick={() => {
            setQuery('')
            setIsOpen(false)
            inputRef.current?.focus()
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          aria-label="Xóa từ khóa tìm kiếm"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      ) : (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-0.5 text-[10px] font-semibold text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200 pointer-events-none shadow-2xs">
          <span>Ctrl</span>
          <span>K</span>
        </div>
      )}

      {isOpen && query.trim() && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-slate-200/80 rounded-xl shadow-xl z-50 overflow-hidden max-h-[420px] overflow-y-auto">
          {isLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Đang tìm kiếm...</span>
            </div>
          ) : totalResults === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-400">
              Không tìm thấy kết quả nào khớp với &quot;{query.trim()}&quot;.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {/* 1. Công việc */}
              {results.tasks.length > 0 && (
                <div className="p-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Công việc
                  </div>
                  <div className="space-y-0.5">
                    {results.tasks.map((task) => {
                      const idx = getOptionIndex(`task-${task.id}`)
                      const isActive = idx === activeIndex
                      const slug = task.workspaceSlug || fallbackSlug
                      return (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() =>
                            handleSelectPath(
                              `/${slug}/${task.projectKey}/board?taskId=${task.id}`,
                            )
                          }
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isActive ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <WorkTypeIcon type={task.type} sizeClass="w-3.5 h-3.5" />
                            <span className="font-mono text-[11px] font-bold text-indigo-600 shrink-0">
                              {task.taskKey}
                            </span>
                            <span className="text-xs font-medium text-slate-800 truncate">
                              {task.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {task.status && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {task.status.name}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400 truncate max-w-[110px]">
                              {task.workspaceName ? `${task.workspaceName} · ` : ''}
                              <span className="font-mono font-semibold">{task.projectKey}</span>
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 2. Dự án */}
              {results.projects.length > 0 && (
                <div className="p-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Dự án
                  </div>
                  <div className="space-y-0.5">
                    {results.projects.map((project) => {
                      const idx = getOptionIndex(`project-${project.id}`)
                      const isActive = idx === activeIndex
                      const slug = project.workspaceSlug || fallbackSlug
                      return (
                        <button
                          key={project.id}
                          type="button"
                          onClick={() => handleSelectPath(`/${slug}/${project.key}/board`)}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isActive ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FolderKanban className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="font-mono text-[11px] font-bold text-slate-600 shrink-0">
                              {project.key}
                            </span>
                            <span className="text-xs font-medium text-slate-800 truncate">
                              {project.name}
                            </span>
                          </div>
                          {project.workspaceName && (
                            <span className="text-[10px] text-slate-400 truncate max-w-[120px] shrink-0">
                              {project.workspaceName}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 3. Thành viên */}
              {results.members.length > 0 && (
                <div className="p-2">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Thành viên
                  </div>
                  <div className="space-y-0.5">
                    {results.members.map((member) => {
                      const idx = getOptionIndex(`member-${member.userId}`)
                      const isActive = idx === activeIndex
                      const slug = member.workspaceSlug || fallbackSlug
                      return (
                        <button
                          key={member.userId}
                          type="button"
                          onClick={() => handleSelectPath(`/${slug}/settings`)}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isActive ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {(member.fullName || member.email || 'U')
                                .slice(0, 1)
                                .toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-800 truncate">
                                {member.fullName}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {member.email}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {ROLE_LABELS[member.role] || member.role}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
