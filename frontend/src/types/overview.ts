export type TaskPriority = 'high' | 'medium' | 'low'

export type TaskCategory = 'today' | 'in_progress' | 'overdue' | 'upcoming' | 'completed'

export interface OverviewStats {
  activeProjects: {
    count: number
    scrumCount?: number
    kanbanCount?: number
    scrumbanCount?: number
    detail: string
    methodLabel: string
  }
  tasksToday: {
    count: number
    dueTodayCount?: number
    highPriorityCount: number
    overdueCount: number
  }
  sprintProgress: {
    sprintName: string
    percent: number
    currentPoints: number
    totalPoints: number
    completedTasks?: number
    totalTasks?: number
    daysLeft: number | null
    hasActiveSprint: boolean
    activeSprintCount?: number
  }
  workspaceMembers: {
    count: number
    avatars: {
      id: string
      name: string
      initials: string
      bg: string
    }[]
  }
}

export interface MyTaskItem {
  id: string
  key: string
  title: string
  project: string
  projectId: string
  boardRoute: string
  doneStatusId?: string
  todoStatusId?: string
  priority: TaskPriority
  dueTime: string
  assignee: {
    name: string
    initials: string
    bg: string
  }
  completed: boolean
  category: TaskCategory
}

export interface ProjectSummary {
  id: string
  code: string
  sprint: string
  statusTag: string
  statusColor: 'emerald' | 'indigo' | 'purple'
  title: string
  description: string
  progress: number
  tasksCount: number
  doneCount: number
  bugsCount: number
  lead: {
    name: string
    initials: string
    bg: string
  }
  boardRoute: string
  canWriteTask?: boolean
}

export interface DailyVelocity {
  day: string
  tasks: number
  isPeak?: boolean
  isToday?: boolean
  isProjected?: boolean
}

export interface TeamMemberStatus {
  id: string
  name: string
  email?: string
  role: string
  initials: string
  bg: string
}

export interface WorkspaceOverviewResponse {
  workspace: {
    id: string
    name: string
    slug: string
  }
  stats: OverviewStats
  projects: ProjectSummary[]
  myTasks: MyTaskItem[]
  velocity: DailyVelocity[]
  teamMembers: TeamMemberStatus[]
}

export interface NewTaskPayload {
  title: string
  projectId: string
  priority: TaskPriority
}
