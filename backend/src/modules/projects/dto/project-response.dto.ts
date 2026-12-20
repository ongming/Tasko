export class ProjectResponseDto {
  id: string;
  name: string;
  key: string;
  color: string;
  description: string | null;
  settings?: Record<string, any>;
  methodology?: string;
  startDate?: Date | null;
  endDate?: Date | null;
  workspaceId: string;
  ownerId: string;
  tasks?: number;
  currentUserRole?: 'WORKSPACE_ADMIN' | 'OWNER' | 'MEMBER' | 'VIEWER';
  currentUserPermissions?: string[];
  createdAt: Date;
  updatedAt: Date;
}
