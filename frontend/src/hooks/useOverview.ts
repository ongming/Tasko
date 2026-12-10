import { useState, useMemo, useCallback, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useAuthStore } from '@/stores/authStore'
import { workspaceService } from '@/services/workspaceService'
import { taskService } from '@/services/taskService'
import type { WorkspaceResponse } from '@/types/workspace'
import type {
  OverviewStats,
  MyTaskItem,
  ProjectSummary,
  DailyVelocity,
  TeamMemberStatus,
  TaskCategory,
  TaskPriority,
  NewTaskPayload,
} from '../types/overview'

const EMPTY_STATS: OverviewStats = {
  activeProjects: {
    count: 0,
    scrumCount: 0,
    kanbanCount: 0,
    scrumbanCount: 0,
    detail: 'Chưa có dự án',
    methodLabel: '0 công việc',
  },
  tasksToday: {
    count: 0,
    dueTodayCount: 0,
    highPriorityCount: 0,
    overdueCount: 0,
  },
  sprintProgress: {
    sprintName: 'công việc chung',
    percent: 0,
    currentPoints: 0,
    totalPoints: 0,
    completedTasks: 0,
    totalTasks: 0,
    daysLeft: null,
    hasActiveSprint: false,
    activeSprintCount: 0,
  },
  workspaceMembers: {
    count: 1,
    avatars: [],
  },
}

export function useOverview() {
  const { user } = useAuthStore()
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()
  const [activeTab, setActiveTab] = useState<TaskCategory>('today')
  const [tasks, setTasks] = useState<MyTaskItem[]>([])
  const [stats, setStats] = useState<OverviewStats>(EMPTY_STATS)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [velocity, setVelocity] = useState<DailyVelocity[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMemberStatus[]>([])
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isWorkspaceModalOpen, setIsWorkspaceModalOpen] = useState(false)
  const [currentWorkspace, setCurrentWorkspace] = useState<WorkspaceResponse | null>(null)
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = useState(true)

  // Tự động tải danh sách workspace và chọn đúng workspace theo URL slug (nếu có)
  useEffect(() => {
    let isMounted = true
    workspaceService
      .getMyWorkspaces()
      .then((workspaces) => {
        if (isMounted && workspaces && workspaces.length > 0) {
          const matched = workspaceSlug
            ? workspaces.find((w) => w.slug === workspaceSlug) || workspaces[0]
            : workspaces[0]
          setCurrentWorkspace(matched)
        }
      })
      .catch(() => {
        // Giữ null nếu chưa có workspace
      })
      .finally(() => {
        if (isMounted) setIsLoadingWorkspaces(false)
      })

    return () => {
      isMounted = false
    }
  }, [workspaceSlug])

  // Đồng bộ khi có workspace tạo từ Sidebar
  useEffect(() => {
    const handleWorkspaceUpdated = (e: Event) => {
      const customEvent = e as CustomEvent
      if (customEvent.detail) {
        setCurrentWorkspace(customEvent.detail)
      }
    }
    window.addEventListener('workspace-updated', handleWorkspaceUpdated)
    return () => window.removeEventListener('workspace-updated', handleWorkspaceUpdated)
  }, [])

  // Tải toàn bộ dữ liệu Tổng quan qua 1 API tổng hợp duy nhất (khử N+1 requests)
  const loadWorkspaceOverview = useCallback(async () => {
    if (!currentWorkspace?.id) {
      setProjects([])
      setTasks([])
      setVelocity([])
      setTeamMembers([])
      setStats(EMPTY_STATS)
      return
    }

    try {
      const tzOffsetMinutes = -new Date().getTimezoneOffset()
      const overview = await workspaceService.getOverview(currentWorkspace.id, tzOffsetMinutes)

      setProjects(Array.isArray(overview?.projects) ? overview.projects : [])
      setTasks(Array.isArray(overview?.myTasks) ? overview.myTasks : [])
      setVelocity(Array.isArray(overview?.velocity) ? overview.velocity : [])
      setTeamMembers(Array.isArray(overview?.teamMembers) ? overview.teamMembers : [])
      setStats(overview?.stats ?? EMPTY_STATS)
    } catch (err) {
      console.error('Failed to load overview data:', err)
    }
  }, [currentWorkspace?.id])

  useEffect(() => {
    loadWorkspaceOverview()
    const handleProjectCreated = () => loadWorkspaceOverview()
    window.addEventListener('project-created', handleProjectCreated)
    return () => window.removeEventListener('project-created', handleProjectCreated)
  }, [loadWorkspaceOverview])

  // Tạo workspace mới và lưu vào cơ sở dữ liệu qua Backend API
  const handleCreateWorkspace = useCallback(
    async (data: { workspaceName: string; workspaceSlug: string }) => {
      const created = await workspaceService.create({
        name: data.workspaceName,
        slug: data.workspaceSlug,
      })
      setCurrentWorkspace(created)
      setIsWorkspaceModalOpen(false)
      window.dispatchEvent(new CustomEvent('workspace-updated', { detail: created }))
    },
    [],
  )

  // Toggle task completion qua API thật
  const handleToggleTask = useCallback(
    async (taskId: string) => {
      const target = tasks.find((t) => t.id === taskId)
      if (!target) return
      const nextCompleted = !target.completed
      const nextStatusId = nextCompleted ? target.doneStatusId : target.todoStatusId

      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                completed: nextCompleted,
                category: nextCompleted ? 'completed' : 'upcoming',
              }
            : t,
        ),
      )

      if (nextStatusId) {
        try {
          await taskService.moveProjectTask(target.projectId, target.id, {
            statusId: nextStatusId,
          })
          await loadWorkspaceOverview()
        } catch (err) {
          console.error('Failed to toggle task status:', err)
          await loadWorkspaceOverview()
        }
      }
    },
    [tasks, loadWorkspaceOverview],
  )

  // Tạo công việc thật qua API
  const handleCreateTask = useCallback(
    async (payload: NewTaskPayload) => {
      if (!payload.projectId) return
      const priorityMap: Record<TaskPriority, 'HIGH' | 'MEDIUM' | 'LOW'> = {
        high: 'HIGH',
        medium: 'MEDIUM',
        low: 'LOW',
      }
      await taskService.createProjectTask(payload.projectId, {
        title: payload.title,
        priority: priorityMap[payload.priority],
        assigneeId: user?.id,
      })
      setIsCreateModalOpen(false)
      await loadWorkspaceOverview()
    },
    [user?.id, loadWorkspaceOverview],
  )

  // Counts for tabs
  const tabCounts = useMemo(() => {
    return {
      today: tasks.filter((t) => t.category === 'today' && !t.completed).length,
      in_progress: tasks.filter((t) => t.category === 'in_progress' && !t.completed).length,
      overdue: tasks.filter((t) => t.category === 'overdue' && !t.completed).length,
      upcoming: tasks.filter((t) => t.category === 'upcoming' && !t.completed).length,
      completed: tasks.filter((t) => t.completed || t.category === 'completed').length,
    }
  }, [tasks])

  // Filtered tasks based on activeTab
  const filteredTasks = useMemo(() => {
    if (activeTab === 'completed') {
      return tasks.filter((t) => t.completed || t.category === 'completed')
    }
    return tasks.filter((t) => t.category === activeTab && !t.completed)
  }, [tasks, activeTab])

  return {
    stats,
    projects,
    velocity,
    teamMembers,
    activeTab,
    tabCounts,
    filteredTasks,
    isCreateModalOpen,
    isWorkspaceModalOpen,
    currentWorkspace,
    isLoadingWorkspaces,
    setActiveTab,
    handleToggleTask,
    handleCreateTask,
    handleCreateWorkspace,
    openCreateModal: () => setIsCreateModalOpen(true),
    closeCreateModal: () => setIsCreateModalOpen(false),
    openWorkspaceModal: () => setIsWorkspaceModalOpen(true),
    closeWorkspaceModal: () => setIsWorkspaceModalOpen(false),
  }
}
