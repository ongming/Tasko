import { describe, it, expect } from 'vitest'
import {
  getProjectMethodology,
  isScrumProject,
  supportsBacklog,
  supportsSprints,
  supportsWipLimit,
} from './projectMethod'
import type { Project } from '@/types/workspace'

const makeProject = (
  methodology?: 'SCRUM' | 'KANBAN' | 'SCRUMBAN',
  methodId?: string,
): Project => ({
  id: 'p-1',
  name: 'Test',
  key: 'TST',
  color: 'bg-indigo-600',
  methodology,
  settings: methodId ? { method_id: methodId } : undefined,
})

describe('projectMethod helpers', () => {
  it('ưu tiên project.methodology hơn settings.method_id nếu lệch nhau', () => {
    const proj = makeProject('KANBAN', 'scrum')
    expect(getProjectMethodology(proj)).toBe('KANBAN')
    expect(isScrumProject(proj)).toBe(false)
    expect(supportsSprints(proj)).toBe(false)
    expect(supportsBacklog(proj)).toBe(false)
    expect(supportsWipLimit(proj)).toBe(true)
  })

  it('xác định đúng các capability cho SCRUM, KANBAN, SCRUMBAN', () => {
    const scrum = makeProject('SCRUM')
    expect(supportsSprints(scrum)).toBe(true)
    expect(supportsBacklog(scrum)).toBe(true)
    expect(supportsWipLimit(scrum)).toBe(false)

    const kanban = makeProject('KANBAN')
    expect(supportsSprints(kanban)).toBe(false)
    expect(supportsBacklog(kanban)).toBe(false)
    expect(supportsWipLimit(kanban)).toBe(true)

    const scrumban = makeProject('SCRUMBAN')
    expect(supportsSprints(scrumban)).toBe(true)
    expect(supportsBacklog(scrumban)).toBe(true)
    expect(supportsWipLimit(scrumban)).toBe(true)
  })
})
