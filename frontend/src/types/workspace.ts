import { LucideIcon } from 'lucide-react'

export type ProjectAccessRole = 'WORKSPACE_ADMIN' | 'OWNER' | 'MEMBER' | 'VIEWER';

export interface Project {
  id: string;
  name: string;
  count?: number;
  color: string;
  key?: string;
  description?: string | null;
  methodology?: 'SCRUM' | 'KANBAN' | 'SCRUMBAN';
  startDate?: string | null;
  endDate?: string | null;
  settings?: Record<string, any>;
  workspaceId?: string;
  ownerId?: string;
  currentUserRole?: ProjectAccessRole;
  currentUserPermissions?: string[];
  lead?: string;
  status?: string;
  tasks?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
}

export interface ProjectViewType {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  isCore: boolean;
  onlyScrum?: boolean;
  description: string;
}

export interface WorkspaceMember {
  name: string;
  email: string;
  role: string;
  initials: string;
  color: string;
}

export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export interface CreateWorkspacePayload {
  name: string;
  slug: string;
  description?: string;
}

export interface WorkspaceResponse {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  role: WorkspaceRole;
  permissions?: string[];
  ownerId: string;
  memberCount?: number;
  createdAt: string;
  updatedAt: string;
}

export function canCreateWorkspaceProject(
  workspace?: { role?: WorkspaceRole; permissions?: string[] } | null,
): boolean {
  if (!workspace) return false;
  if (Array.isArray(workspace.permissions)) {
    return (
      workspace.permissions.includes('WORKSPACE_PROJECT_CREATE') ||
      workspace.permissions.includes('WORKSPACE_ADMIN')
    );
  }
  return workspace.role === 'OWNER' || workspace.role === 'ADMIN';
}

export interface WorkspaceSearchProjectItem {
  id: string;
  key: string;
  name: string;
  color: string;
  workspaceSlug?: string;
  workspaceName?: string;
}

export interface WorkspaceSearchTaskItem {
  id: string;
  taskKey: string;
  title: string;
  projectKey: string;
  projectName: string;
  workspaceSlug?: string;
  workspaceName?: string;
  status: {
    name: string;
    category: 'TODO' | 'IN_PROGRESS' | 'DONE' | string;
    color: string;
  } | null;
  type: {
    name: string;
    icon: string;
    color: string;
  } | null;
}

export interface WorkspaceSearchMemberItem {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  role: WorkspaceRole;
  workspaceSlug?: string;
  workspaceName?: string;
}

export interface WorkspaceSearchResult {
  projects: WorkspaceSearchProjectItem[];
  tasks: WorkspaceSearchTaskItem[];
  members: WorkspaceSearchMemberItem[];
}
