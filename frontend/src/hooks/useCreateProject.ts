import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useNavigate, useSearchParams, useParams } from 'react-router-dom'
import { projectService } from '@/services/projectService'
import { workspaceService } from '@/services/workspaceService'
import { userService, type UserSearchItem } from '@/services/userService'
import { aiDocumentService } from '@/services/aiDocumentService'
import { useAuthStore } from '@/stores/authStore'
import {
  AGILE_METHODS,
  BUSINESS_DOMAINS,
  METHOD_DETAILS,
  PROJECT_TEMPLATES,
  DEFAULT_WORK_TYPES,
  generateProjectKey,
} from '@/components/create-project'
import type {
  AgileCardConfig,
  BusinessDomain,
  WorkflowStage,
  CustomWorkType,
  CreateProjectStep,
  CreateProjectState,
  PendingProjectMember,
} from '@/types/createProject'
import type { ProjectTemplate } from '@/types/projectTemplate'
import type { WorkspaceMemberItem, Role } from '@/types/member'
import { canCreateWorkspaceProject } from '@/types/workspace'

/**
 * Custom Hook quản lý toàn bộ nghiệp vụ, trạng thái và tác vụ mạng cho trang Tạo dự án
 * Tách biệt hoàn toàn khỏi giao diện (Separation of Concerns).
 * Tận dụng TypeScript Type Inference: Tự động suy luận kiểu trả về mà không cần boilerplate interface thủ công.
 */
export function useCreateProject() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()

  // Lấy workspaceId từ URL query param (?workspaceId=...) hoặc tải danh sách workspace của user
  const [workspaceId, setWorkspaceId] = useState<string>(searchParams.get('workspaceId') || '')
  const [activeSlug, setActiveSlug] = useState<string>(workspaceSlug || '')
  const [canCreateProject, setCanCreateProject] = useState<boolean>(true)
  const [isCheckingPermission, setIsCheckingPermission] = useState<boolean>(true)

  useEffect(() => {
    let cancelled = false
    setIsCheckingPermission(true)
    workspaceService
      .getMyWorkspaces()
      .then((workspaces) => {
        if (cancelled) return
        if (workspaces && workspaces.length > 0) {
          const matched =
            (workspaceId ? workspaces.find((w) => w.id === workspaceId) : undefined) ||
            (workspaceSlug ? workspaces.find((w) => w.slug === workspaceSlug) : undefined) ||
            workspaces[0]
          if (matched) {
            setWorkspaceId(matched.id)
            setActiveSlug(matched.slug)
            setCanCreateProject(canCreateWorkspaceProject(matched))
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsCheckingPermission(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [workspaceId, workspaceSlug])

  // 1. Quản lý phân bước (Step Management)
  const [step, setStep] = useState<CreateProjectStep>(1)

  // 2. Trạng thái lựa chọn phương pháp & mô hình
  const [selectedMethod, setSelectedMethod] = useState<AgileCardConfig | null>(null)
  const [selectedDomain, setSelectedDomain] = useState<BusinessDomain>(BUSINESS_DOMAINS[0]!)
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate | null>(PROJECT_TEMPLATES[0]!)

  // 3. Trạng thái Form tạo dự án
  const [projectName, setProjectName] = useState('')
  const [projectKey, setProjectKey] = useState('')
  const [projectColor, setProjectColor] = useState('bg-indigo-600')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [isAiAnalyzing, setIsAiAnalyzing] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)

  // 4. Trạng thái Tùy biến nâng cao (Workflow & Work Types)
  const [workflow, setWorkflow] = useState<WorkflowStage[]>([])
  const [workTypes, setWorkTypes] = useState<CustomWorkType[]>(DEFAULT_WORK_TYPES)
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)

  // 5. Trạng thái Thành viên dự án (nạp từ Workspace & tìm kiếm tùy chỉnh)
  const currentUser = useAuthStore((s) => s.user)
  const [workspaceMembers, setWorkspaceMembers] = useState<WorkspaceMemberItem[]>([])
  const [projectRoles, setProjectRoles] = useState<Role[]>([])
  const [pendingMembers, setPendingMembers] = useState<PendingProjectMember[]>([])
  const [memberSearchQuery, setMemberSearchQuery] = useState('')
  const [searchedUsers, setSearchedUsers] = useState<UserSearchItem[]>([])
  const [isSearchingMembers, setIsSearchingMembers] = useState(false)
  const initializedWsMembersForRef = useRef<string | null>(null)

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false

    Promise.all([
      workspaceService.getMembers?.(workspaceId).catch(() => []) ?? Promise.resolve([]),
      projectService.getRoles?.('PROJECT').catch(() => []) ?? Promise.resolve([]),
    ]).then(([wsMembers, roles]) => {
      if (cancelled) return
      const safeMembers = Array.isArray(wsMembers) ? wsMembers : []
      const safeRoles = Array.isArray(roles) ? roles : []
      setWorkspaceMembers(safeMembers)
      setProjectRoles(safeRoles)

      // Mặc định thêm sẵn toàn bộ thành viên hiện có trong Workspace (trừ người tạo) để có thể bỏ bớt nếu muốn
      if (initializedWsMembersForRef.current !== workspaceId) {
        initializedWsMembersForRef.current = workspaceId
        const assignable = safeRoles.filter((r) => r.name !== 'OWNER')
        const defaultRoleId =
          assignable.find((r) => r.name === 'MEMBER')?.id || assignable[0]?.id || ''
        setPendingMembers(
          safeMembers
            .filter((wm) => wm.userId !== currentUser?.id)
            .map((wm) => ({
              userId: wm.userId,
              fullName: wm.user?.fullName || wm.user?.email || 'Thành viên',
              email: wm.user?.email || '',
              avatarUrl: wm.user?.avatarUrl,
              roleId: defaultRoleId,
            })),
        )
      }
    })

    return () => {
      cancelled = true
    }
  }, [workspaceId, currentUser?.id])

  useEffect(() => {
    const q = memberSearchQuery.trim()
    if (q.length < 2) {
      setSearchedUsers([])
      setIsSearchingMembers(false)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        setIsSearchingMembers(true)
        const users =
          (await userService.searchUsers?.(q, workspaceId || undefined).catch(() => [])) || []
        const workspaceUserIds = new Set(workspaceMembers.map((wm) => wm.userId))
        const filteredUsers = Array.isArray(users)
          ? workspaceUserIds.size > 0
            ? users.filter((u) => workspaceUserIds.has(u.id))
            : users
          : []
        if (!cancelled) {
          setSearchedUsers(filteredUsers)
        }
      } finally {
        if (!cancelled) setIsSearchingMembers(false)
      }
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [memberSearchQuery, workspaceId, workspaceMembers])

  const assignableRoles = useMemo(
    () => projectRoles.filter((r) => r.name !== 'OWNER'),
    [projectRoles],
  )

  const defaultMemberRoleId = useMemo(() => {
    const memberRole = assignableRoles.find((r) => r.name === 'MEMBER')
    return memberRole?.id || assignableRoles[0]?.id || ''
  }, [assignableRoles])

  const availableWorkspaceMembers = useMemo(() => {
    const selectedIds = new Set(pendingMembers.map((m) => m.userId))
    return workspaceMembers.filter(
      (wm) => wm.userId !== currentUser?.id && !selectedIds.has(wm.userId),
    )
  }, [workspaceMembers, pendingMembers, currentUser?.id])

  const addPendingMember = useCallback(
    (member: {
      userId: string
      fullName: string
      email: string
      avatarUrl?: string | null
      roleId?: string
    }) => {
      if (!member.userId || member.userId === currentUser?.id) return
      setPendingMembers((prev) => {
        if (prev.some((m) => m.userId === member.userId)) return prev
        return [
          ...prev,
          {
            userId: member.userId,
            fullName: member.fullName,
            email: member.email,
            avatarUrl: member.avatarUrl,
            roleId: member.roleId || defaultMemberRoleId,
          },
        ]
      })
    },
    [currentUser?.id, defaultMemberRoleId],
  )

  const removePendingMember = useCallback((userId: string) => {
    setPendingMembers((prev) => prev.filter((m) => m.userId !== userId))
  }, [])

  const updatePendingMemberRole = useCallback((userId: string, roleId: string) => {
    setPendingMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, roleId } : m)),
    )
  }, [])

  const addAllWorkspaceMembers = useCallback(() => {
    setPendingMembers((prev) => {
      const existingIds = new Set(prev.map((m) => m.userId))
      const extras: PendingProjectMember[] = workspaceMembers
        .filter((wm) => wm.userId !== currentUser?.id && !existingIds.has(wm.userId))
        .map((wm) => ({
          userId: wm.userId,
          fullName: wm.user?.fullName || wm.user?.email || 'Thành viên',
          email: wm.user?.email || '',
          avatarUrl: wm.user?.avatarUrl,
          roleId: defaultMemberRoleId,
        }))
      return extras.length > 0 ? [...prev, ...extras] : prev
    })
  }, [workspaceMembers, currentUser?.id, defaultMemberRoleId])

  // 6. Trạng thái AI Assistant Modal
  const [isAiModalOpen, setIsAiModalOpen] = useState(false)
  const [aiUploadedFile, setAiUploadedFile] = useState<File | null>(null)
  const [aiPrompt, setAiPrompt] = useState('')

  // Điều hướng đóng trang về danh sách dự án
  const handleClose = useCallback(() => {
    navigate('/workspace/projects')
  }, [navigate])

  // Lắng nghe phím Escape cấp độ ứng dụng
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAiModalOpen) {
          setIsAiModalOpen(false)
        } else if (step === 3) {
          setStep(2)
        } else if (step === 2) {
          setStep(1)
          setSelectedMethod(null)
        } else {
          handleClose()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [step, isAiModalOpen, handleClose])

  // Xử lý thay đổi tên dự án & tự động sinh Key quốc tế chuẩn hóa
  const handleNameChange = useCallback(
    (val: string) => {
      setProjectName(val)
      if (error) setError('')
      const key = generateProjectKey(val)
      setProjectKey(key)
    },
    [error],
  )

  // Bước 1 -> Bước 2: Chọn phương pháp
  const selectMethod = useCallback(
    (method: AgileCardConfig) => {
      setSelectedMethod(method)
      const currentTemplate = selectedTemplate || PROJECT_TEMPLATES[0]!
      const initialName = `${currentTemplate.defaultPrefix} ${method.title}`
      setProjectName(initialName)
      handleNameChange(initialName)

      // Khởi tạo Workflow theo template đã chọn
      const initialWorkflow: WorkflowStage[] = currentTemplate.workflow.map((label, idx) => {
        let category: 'TODO' | 'IN_PROGRESS' | 'DONE' = 'IN_PROGRESS'
        if (idx === 0) category = 'TODO'
        else if (idx === currentTemplate.workflow.length - 1) category = 'DONE'

        return {
          id: `wf-${idx}-${Date.now()}`,
          label,
          category,
          color: category === 'TODO' ? '#94a3b8' : category === 'DONE' ? '#10b981' : '#4f46e5',
        }
      })
      setWorkflow(initialWorkflow)

      // Khởi tạo Work Types theo template đã chọn
      const initialWorkTypes: CustomWorkType[] = currentTemplate.workTypes.map((label, idx) => ({
        id: `wt-${idx}-${label.toLowerCase().replace(/\s+/g, '-')}`,
        label,
        iconKey: label.toLowerCase().includes('bug') ? 'Bug' : label.toLowerCase().includes('module') ? 'Package' : 'CheckSquare',
        color: idx === 0 ? 'bg-purple-100 text-purple-700 border-purple-200' : 'bg-blue-100 text-blue-700 border-blue-200',
      }))
      setWorkTypes(initialWorkTypes)
      setStep(2)
    },
    [selectedTemplate, handleNameChange],
  )

  // Tùy biến Workflow
  const updateWorkflowLabel = useCallback((id: string, label: string) => {
    setWorkflow((prev) => prev.map((item) => (item.id === id ? { ...item, label } : item)))
  }, [])

  const updateWorkflowCategory = useCallback((id: string, category: 'TODO' | 'IN_PROGRESS' | 'DONE') => {
    const colorMap = {
      TODO: '#94a3b8',
      IN_PROGRESS: '#4f46e5',
      DONE: '#10b981',
    }
    setWorkflow((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              category,
              color: colorMap[category],
            }
          : item,
      ),
    )
  }, [])

  const addWorkflowStage = useCallback(() => {
    setWorkflow((prev) => [
      ...prev,
      {
        id: `wf-${crypto.randomUUID()}`,
        label: `Giai đoạn ${prev.length + 1}`,
        category: 'IN_PROGRESS',
        color: '#4f46e5',
      },
    ])
  }, [])

  const removeWorkflowStage = useCallback((id: string) => {
    setWorkflow((prev) => {
      if (prev.length <= 2) return prev // Tối thiểu phải giữ lại 2 trạng thái
      return prev.filter((item) => item.id !== id)
    })
  }, [])

  // Tùy biến Work Types
  const updateWorkTypeLabel = useCallback((id: string, label: string) => {
    setWorkTypes((prev) => prev.map((item) => (item.id === id ? { ...item, label } : item)))
  }, [])

  const updateWorkTypeIcon = useCallback((id: string, iconKey: string) => {
    setWorkTypes((prev) => prev.map((item) => (item.id === id ? { ...item, iconKey } : item)))
  }, [])

  const updateWorkTypeColor = useCallback((id: string, color: string) => {
    setWorkTypes((prev) => prev.map((item) => (item.id === id ? { ...item, color } : item)))
  }, [])

  const addWorkType = useCallback(() => {
    setWorkTypes((prev) => [
      ...prev,
      {
        id: `wt-${crypto.randomUUID()}`,
        label: `Loại mới ${prev.length + 1}`,
        iconKey: 'CheckSquare',
        color: 'bg-slate-100 text-slate-700 border-slate-200',
      },
    ])
  }, [])

  const removeWorkType = useCallback((id: string) => {
    setWorkTypes((prev) => {
      // Giữ lại ít nhất 2 loại công việc và không xóa 'module'
      if (prev.length <= 2 || id === 'module') return prev
      return prev.filter((item) => item.id !== id)
    })
  }, [])

  // Đặt lại cấu hình mặc định (Reset)
  const resetConfiguration = useCallback(() => {
    const currentTemplate = selectedTemplate || PROJECT_TEMPLATES[0]!
    const initialWorkflow: WorkflowStage[] = currentTemplate.workflow.map((label, idx) => {
      let category: 'TODO' | 'IN_PROGRESS' | 'DONE' = 'IN_PROGRESS'
      if (idx === 0) category = 'TODO'
      else if (idx === currentTemplate.workflow.length - 1) category = 'DONE'
      return {
        id: `wf-${idx}-${Date.now()}`,
        label,
        category,
        color: category === 'TODO' ? '#94a3b8' : category === 'DONE' ? '#10b981' : '#4f46e5',
      }
    })
    setWorkflow(initialWorkflow)

    const initialWorkTypes: CustomWorkType[] = currentTemplate.workTypes.map((label, idx) => ({
      id: `wt-${idx}-${label.toLowerCase().replace(/\s+/g, '-')}`,
      label,
      iconKey: label.toLowerCase().includes('bug') ? 'Bug' : label.toLowerCase().includes('module') ? 'Package' : 'CheckSquare',
      color: idx === 0 ? 'bg-purple-100 text-purple-700 border-purple-200' : 'bg-blue-100 text-blue-700 border-blue-200',
    }))
    setWorkTypes(initialWorkTypes)
  }, [selectedTemplate])

  const toggleAdvanced = useCallback(() => {
    setIsAdvancedOpen((prev) => !prev)
  }, [])

  // Tại Bước 2: Chọn mẫu mô hình dự án (ProjectTemplate)
  const selectTemplate = useCallback(
    (template: ProjectTemplate) => {
      setSelectedTemplate(template)
      // Cập nhật selectedDomain tương thích
      const matchedDomain = BUSINESS_DOMAINS.find((d) => d.id === template.id) || BUSINESS_DOMAINS[0]!
      setSelectedDomain(matchedDomain)

      const newName = `${template.defaultPrefix} ${selectedMethod?.title || 'Project'}`
      setProjectName(newName)
      handleNameChange(newName)

      // Cập nhật Workflow & WorkTypes tương ứng
      const updatedWorkflow: WorkflowStage[] = template.workflow.map((label, idx) => {
        let category: 'TODO' | 'IN_PROGRESS' | 'DONE' = 'IN_PROGRESS'
        if (idx === 0) category = 'TODO'
        else if (idx === template.workflow.length - 1) category = 'DONE'

        return {
          id: `wf-${idx}-${Date.now()}`,
          label,
          category,
          color: category === 'TODO' ? '#94a3b8' : category === 'DONE' ? '#10b981' : '#4f46e5',
        }
      })
      setWorkflow(updatedWorkflow)

      const updatedWorkTypes: CustomWorkType[] = template.workTypes.map((label, idx) => ({
        id: `wt-${idx}-${label.toLowerCase().replace(/\s+/g, '-')}`,
        label,
        iconKey: label.toLowerCase().includes('bug') ? 'Bug' : label.toLowerCase().includes('module') ? 'Package' : 'CheckSquare',
        color: idx === 0 ? 'bg-purple-100 text-purple-700 border-purple-200' : 'bg-blue-100 text-blue-700 border-blue-200',
      }))
      setWorkTypes(updatedWorkTypes)
    },
    [selectedMethod, handleNameChange],
  )

  // Giữ lại selectDomain để tương thích ngược nếu cần
  const selectDomain = useCallback(
    (domain: BusinessDomain) => {
      setSelectedDomain(domain)
      const matchedTemplate = PROJECT_TEMPLATES.find((t) => t.id === domain.id)
      if (matchedTemplate) {
        setSelectedTemplate(matchedTemplate)
      }
      const newName = `${domain.defaultPrefix} ${selectedMethod?.title || 'Project'}`
      setProjectName(newName)
      handleNameChange(newName)
    },
    [selectedMethod, handleNameChange],
  )

  // Bước 2 -> Bước 3: Chuyển sang trang thiết lập cuối cùng
  const proceedToFinalStep = useCallback(() => {
    setStep(3)
  }, [])

  // Quay lại Bước 1
  const backToStepOne = useCallback(() => {
    setSelectedMethod(null)
    setStep(1)
  }, [])

  // Quay lại Bước 2
  const backToStepTwo = useCallback(() => {
    setStep(2)
  }, [])

  // Submit tạo dự án qua API
  const handleCreateSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!projectName.trim()) {
        setError('Vui lòng nhập tên dự án')
        return
      }

      if (!workspaceId) {
        setError('Chưa xác định được không gian làm việc. Vui lòng thử lại hoặc chọn một Workspace.')
        return
      }

      try {
        setIsSubmitting(true)
        setError('')

        const methodId = selectedMethod?.id || 'kanban'
        const methodology = methodId.toUpperCase() as 'SCRUM' | 'KANBAN' | 'SCRUMBAN'

        const payload = {
          name: projectName.trim(),
          key: (projectKey.trim() || 'PROJ').toUpperCase(),
          color: projectColor,
          workspaceId,
          methodology,
          workflow: workflow.map((w) => ({
            label: w.label,
            category: w.category || 'IN_PROGRESS',
            color: w.color,
          })),
          workTypes: workTypes.map((wt, idx) => ({
            label: wt.label,
            icon: wt.iconKey,
            color: wt.color,
            isModule: idx === 0,
          })),
          ...(pendingMembers.length > 0
            ? {
                members: pendingMembers.map((m) => ({
                  userId: m.userId,
                  ...(m.roleId ? { roleId: m.roleId } : {}),
                })),
              }
            : {}),
          settings: {
            template_id: selectedTemplate?.id || 'default',
            method_id: selectedMethod?.id || 'kanban',
            views:
              selectedMethod?.id === 'scrum' || selectedMethod?.id === 'scrumban'
                ? ['control', 'board', 'backlog']
                : ['control', 'board'],
          },
        }

        console.log('Submitting project creation payload:', payload)

        const newProject = await projectService.createProject(payload)

        // Bắn event để Sidebar và Dashboard tự động làm mới danh sách tức thời
        window.dispatchEvent(new CustomEvent('project-created', { detail: newProject }))

        const targetSlug = activeSlug || workspaceSlug
        const targetKey = newProject?.key || newProject?.id
        const defaultTab = selectedMethod?.id === 'scrum' ? 'backlog' : 'board'
        if (targetSlug && targetKey) {
          navigate(`/${targetSlug}/${targetKey}/${defaultTab}`)
        } else if (targetKey) {
          navigate(`/workspace/${defaultTab}?project=${targetKey}`)
        } else {
          navigate(targetSlug ? `/${targetSlug}/projects` : '/workspace/projects')
        }
      } catch (err: unknown) {
        console.error('Failed to create project:', err)
        let errorMsg = 'Không thể khởi tạo dự án. Vui lòng thử lại.'
        if (typeof err === 'object' && err !== null) {
          const responseData = (err as { response?: { data?: { message?: string | string[] } } }).response?.data
          if (responseData?.message) {
            errorMsg = Array.isArray(responseData.message)
              ? responseData.message.join(', ')
              : responseData.message
          } else if ('message' in err && typeof (err as { message?: string }).message === 'string') {
            errorMsg = (err as { message: string }).message
          }
        }
        setError(errorMsg)
      } finally {
        setIsSubmitting(false)
      }
    },
    [
      projectName,
      projectKey,
      projectColor,
      workspaceId,
      activeSlug,
      workspaceSlug,
      navigate,
      workflow,
      workTypes,
      selectedTemplate,
      selectedMethod,
      pendingMembers,
    ],
  )

  // Xử lý nộp yêu cầu khởi tạo AI: gọi Gemini phân tích tài liệu / prompt và điền sẵn cấu hình dự án
  const handleAiSubmit = useCallback(async () => {
    if (isAiAnalyzing) return
    if (!aiUploadedFile && !aiPrompt.trim()) {
      setAiError('Vui lòng tải lên tài liệu hoặc nhập mô tả dự án để AI phân tích.')
      return
    }

    setIsAiAnalyzing(true)
    setAiError(null)
    try {
      const suggestion = await aiDocumentService.suggestProjectSetup({
        file: aiUploadedFile,
        prompt: aiPrompt,
        projectName,
      })

      const categoryColorMap: Record<'TODO' | 'IN_PROGRESS' | 'DONE', string> = {
        TODO: '#64748b',
        IN_PROGRESS: '#3b82f6',
        DONE: '#10b981',
      }
      const workTypePalette = ['#6366f1', '#ef4444', '#8b5cf6', '#0ea5e9', '#10b981', '#f59e0b']

      const matchedMethod = AGILE_METHODS.find((m) => m.id === suggestion.method) ?? AGILE_METHODS[0]
      setSelectedMethod(matchedMethod)

      setProjectName(suggestion.projectName)
      setProjectKey(generateProjectKey(suggestion.projectName))

      const now = Date.now()
      setWorkflow(
        suggestion.workflow.map((stage, idx) => ({
          id: `ai-stage-${idx}-${now}`,
          label: stage.label,
          category: stage.category,
          color: categoryColorMap[stage.category] ?? '#64748b',
        })),
      )

      setWorkTypes(
        suggestion.workTypes.map((wt, idx) => ({
          id: wt.isModule ? 'wt-module' : `ai-wt-${idx}-${now}`,
          label: wt.label,
          iconKey: wt.iconKey,
          color: wt.isModule ? '#6366f1' : workTypePalette[idx % workTypePalette.length],
        })),
      )

      setIsAdvancedOpen(true)
      setError('')
      setIsAiModalOpen(false)
      setStep(3)
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Không thể phân tích dự án bằng AI. Vui lòng thử lại.',
      )
    } finally {
      setIsAiAnalyzing(false)
    }
  }, [aiPrompt, aiUploadedFile, isAiAnalyzing, projectName])

  return {
    state: {
      step,
      selectedMethod,
      selectedDomain,
      selectedTemplate,
      projectName,
      projectKey,
      projectColor,
      isSubmitting,
      error,
      isAiModalOpen,
      isAiAnalyzing,
      aiError,
      aiUploadedFile,
      aiPrompt,
      workflow,
      workTypes,
      isAdvancedOpen,
      availableWorkspaceMembers,
      assignableRoles,
      pendingMembers,
      memberSearchQuery,
      searchedUsers,
      isSearchingMembers,
      canCreateProject,
      isCheckingPermission,
    },
    actions: {
      setStep,
      setSelectedMethod,
      selectMethod,
      selectDomain,
      selectTemplate,
      proceedToFinalStep,
      backToStepOne,
      backToStepTwo,
      handleNameChange,
      setProjectKey,
      setProjectColor,
      handleClose,
      handleCreateSubmit,
      updateWorkflowLabel,
      updateWorkflowCategory,
      addWorkflowStage,
      removeWorkflowStage,
      updateWorkTypeLabel,
      updateWorkTypeIcon,
      updateWorkTypeColor,
      addWorkType,
      removeWorkType,
      resetConfiguration,
      toggleAdvanced,
      setMemberSearchQuery,
      addPendingMember,
      removePendingMember,
      updatePendingMemberRole,
      addAllWorkspaceMembers,
      setIsAiModalOpen,
      setAiPrompt,
      setAiUploadedFile,
      handleAiSubmit,
    },
  }
}

export type CreateProjectActions = ReturnType<typeof useCreateProject>['actions']
export type { CreateProjectState, CreateProjectStep } from '@/types/createProject'
