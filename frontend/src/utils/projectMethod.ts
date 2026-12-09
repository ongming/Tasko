import type { Project } from '@/types/workspace'

export type ProjectMethodologyType = 'SCRUM' | 'KANBAN' | 'SCRUMBAN'

/**
 * Chuẩn hóa phương pháp quản lý của dự án.
 * Ưu tiên cột `project.methodology` từ CSDL, chỉ fallback sang `settings.method_id` khi thiếu.
 */
export function getProjectMethodology(project?: Project | null): ProjectMethodologyType {
  if (!project) return 'KANBAN'
  const rawMethodology = project.methodology?.toUpperCase()
  if (
    rawMethodology === 'SCRUM' ||
    rawMethodology === 'KANBAN' ||
    rawMethodology === 'SCRUMBAN'
  ) {
    return rawMethodology
  }

  const fallbackMethod = project.settings?.method_id?.toUpperCase()
  if (
    fallbackMethod === 'SCRUM' ||
    fallbackMethod === 'KANBAN' ||
    fallbackMethod === 'SCRUMBAN'
  ) {
    return fallbackMethod
  }

  return 'KANBAN'
}

/**
 * Xác định dự án có sử dụng phương pháp Scrum hoặc Scrumban (có Backlog & Sprint) hay không.
 */
export function isScrumProject(project?: Project | null): boolean {
  if (!project) return false
  const method = getProjectMethodology(project)
  return method === 'SCRUM' || method === 'SCRUMBAN'
}

export function supportsSprints(project?: Project | null): boolean {
  return isScrumProject(project)
}

export function supportsBacklog(project?: Project | null): boolean {
  return isScrumProject(project)
}

export function supportsWipLimit(project?: Project | null): boolean {
  if (!project) return false
  const method = getProjectMethodology(project)
  return method === 'KANBAN' || method === 'SCRUMBAN'
}
