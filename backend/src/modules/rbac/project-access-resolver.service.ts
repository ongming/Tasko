import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';
import { Workspace } from '../workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../workspaces/enums/workspace-role.enum.js';
import { Sprint } from '../sprints/entities/sprint.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { User } from '../auth/entities/user.entity.js';

export const ALL_WORKSPACE_PERMISSIONS = [
  'WORKSPACE_ADMIN',
  'WORKSPACE_MEMBER_MANAGE',
  'WORKSPACE_PROJECT_VIEW',
  'WORKSPACE_PROJECT_CREATE',
] as const;

export const ALL_PROJECT_PERMISSIONS = [
  'PROJECT_CONFIGURE',
  'PROJECT_MANAGE',
  'SPRINT_MANAGE',
  'TASK_WRITE',
  'COLLAB_AND_AI_USE',
  'PROJECT_VIEW_ONLY',
] as const;

export interface WorkspaceAccessContext {
  workspaceId: string;
  member: WorkspaceMember;
  isWorkspaceOwner: boolean;
  isWorkspaceAdmin: boolean;
  permissions: Set<string>;
}

export interface ProjectAccessContext {
  project: Project;
  workspaceAccess: WorkspaceAccessContext | null;
  projectMember: ProjectMember | null;
  isWorkspaceAdmin: boolean;
  permissions: Set<string>;
}

export interface AccessibleProjectScope {
  workspaceIds: string[];
  fullAccessWorkspaceIds: Set<string>;
  memberProjectIds: Set<string>;
}

export interface ResolveProjectOptions {
  userId?: string;
  workspaceId?: string;
  workspaceSlug?: string;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ProjectAccessResolver {
  constructor(
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(ProjectMember)
    private readonly projectMemberRepository: Repository<ProjectMember>,
    @InjectRepository(Workspace)
    private readonly workspaceRepository: Repository<Workspace>,
    @InjectRepository(WorkspaceMember)
    private readonly workspaceMemberRepository: Repository<WorkspaceMember>,
    @InjectRepository(Sprint)
    private readonly sprintRepository: Repository<Sprint>,
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  isUuid(value: string | null | undefined): boolean {
    return typeof value === 'string' && UUID_REGEX.test(value.trim());
  }

  async isUserActive(userId: string): Promise<boolean> {
    if (!this.isUuid(userId)) {
      return false;
    }
    const user = await this.userRepository.findOne({
      where: { id: userId, is_active: true },
      select: { id: true },
    });
    return Boolean(user);
  }

  async resolveWorkspaceId(workspaceIdOrSlug: string | null | undefined): Promise<string | null> {
    const trimmed = workspaceIdOrSlug?.trim();
    if (!trimmed) {
      return null;
    }

    if (this.isUuid(trimmed)) {
      return trimmed;
    }

    const workspace = await this.workspaceRepository.findOne({
      where: { slug: trimmed.toLowerCase() },
      select: { id: true },
    });
    return workspace?.id ?? null;
  }

  async resolveProjectIdFromSprint(sprintId: string): Promise<string | null> {
    if (!this.isUuid(sprintId)) {
      return null;
    }
    const sprint = await this.sprintRepository.findOne({
      where: { id: sprintId },
      select: { id: true, project_id: true },
    });
    return sprint?.project_id ?? null;
  }

  async resolveProjectIdFromTask(taskId: string): Promise<string | null> {
    if (!this.isUuid(taskId)) {
      return null;
    }
    const task = await this.taskRepository.findOne({
      where: { id: taskId },
      select: { id: true, project_id: true },
    });
    return task?.project_id ?? null;
  }

  extractRolePermissions(member: {
    roleEntity?: {
      rolePermissions?: Array<{ permission?: { code?: string | null } | null }> | null;
    } | null;
  } | null | undefined): Set<string> {
    const codes =
      member?.roleEntity?.rolePermissions
        ?.map((rp) => rp.permission?.code)
        .filter((code): code is string => Boolean(code)) ?? [];
    return new Set(codes);
  }

  isWorkspaceAdminMember(member: WorkspaceMember, permissions?: Set<string>): boolean {
    const perms = permissions ?? this.extractRolePermissions(member);
    if (member.role === WorkspaceRole.OWNER) {
      return true;
    }
    if (perms.has('WORKSPACE_ADMIN')) {
      return true;
    }
    // Tương thích bản ghi cũ chưa gán roleEntity
    if (!member.roleEntity && member.role === WorkspaceRole.ADMIN) {
      return true;
    }
    return false;
  }

  getWorkspaceEffectivePermissions(member: WorkspaceMember): string[] {
    const perms = this.extractRolePermissions(member);
    if (this.isWorkspaceAdminMember(member, perms)) {
      for (const code of ALL_WORKSPACE_PERMISSIONS) {
        perms.add(code);
      }
      for (const code of ALL_PROJECT_PERMISSIONS) {
        perms.add(code);
      }
    }
    return Array.from(perms);
  }

  async getWorkspaceAccess(
    userId: string,
    workspaceId: string,
  ): Promise<WorkspaceAccessContext | null> {
    if (!userId || !workspaceId) {
      return null;
    }

    const member = await this.workspaceMemberRepository.findOne({
      where: { workspace_id: workspaceId, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });

    if (!member) {
      return null;
    }

    const permissions = this.extractRolePermissions(member);
    const isWorkspaceOwner = member.role === WorkspaceRole.OWNER;
    const isWorkspaceAdmin = this.isWorkspaceAdminMember(member, permissions);

    if (isWorkspaceAdmin) {
      for (const code of ALL_WORKSPACE_PERMISSIONS) {
        permissions.add(code);
      }
    }

    return {
      workspaceId,
      member,
      isWorkspaceOwner,
      isWorkspaceAdmin,
      permissions,
    };
  }

  async assertWorkspacePermission(
    userId: string,
    workspaceIdOrSlug: string,
    requiredPermissions: string[],
  ): Promise<WorkspaceAccessContext> {
    const workspaceId = await this.resolveWorkspaceId(workspaceIdOrSlug);
    if (!workspaceId) {
      throw new ForbiddenException(
        'Bạn không phải là thành viên của không gian làm việc này!',
      );
    }

    const access = await this.getWorkspaceAccess(userId, workspaceId);
    if (!access) {
      throw new ForbiddenException(
        'Bạn không phải là thành viên của không gian làm việc này!',
      );
    }

    if (access.isWorkspaceAdmin) {
      return access;
    }

    const hasAll = requiredPermissions.every((perm) => access.permissions.has(perm));
    if (!hasAll) {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện thao tác này trên không gian làm việc!',
      );
    }

    return access;
  }

  async getAccessibleProjectScope(
    userId: string,
    targetWorkspaceIds?: string[],
  ): Promise<AccessibleProjectScope> {
    const whereClause =
      targetWorkspaceIds && targetWorkspaceIds.length > 0
        ? { user_id: userId, workspace_id: In(targetWorkspaceIds) }
        : { user_id: userId };

    const memberships = await this.workspaceMemberRepository.find({
      where: whereClause,
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });

    const workspaceIds: string[] = [];
    const fullAccessWorkspaceIds = new Set<string>();
    const restrictedWorkspaceIds: string[] = [];

    for (const membership of memberships) {
      const perms = this.extractRolePermissions(membership);
      const isAdmin = this.isWorkspaceAdminMember(membership, perms);
      const canViewProjects =
        isAdmin ||
        perms.has('WORKSPACE_PROJECT_VIEW') ||
        !membership.roleEntity;

      if (!canViewProjects) {
        continue;
      }

      workspaceIds.push(membership.workspace_id);
      if (isAdmin) {
        fullAccessWorkspaceIds.add(membership.workspace_id);
      } else {
        restrictedWorkspaceIds.push(membership.workspace_id);
      }
    }

    const memberProjectIds = new Set<string>();
    const projectMemberships = await this.projectMemberRepository.find({
      where: { user_id: userId },
      relations: { project: true },
    });

    const targetWsSet =
      targetWorkspaceIds && targetWorkspaceIds.length > 0
        ? new Set(targetWorkspaceIds)
        : null;
    const seenWorkspaceIds = new Set(workspaceIds);

    for (const pm of projectMemberships) {
      if (!pm.project || pm.project.deleted_at) {
        continue;
      }
      const wsId = pm.project.workspace_id;
      if (targetWsSet && !targetWsSet.has(wsId)) {
        continue;
      }
      memberProjectIds.add(pm.project.id);
      if (!seenWorkspaceIds.has(wsId)) {
        seenWorkspaceIds.add(wsId);
        workspaceIds.push(wsId);
      }
    }

    return {
      workspaceIds,
      fullAccessWorkspaceIds,
      memberProjectIds,
    };
  }

  canSeeProject(
    project: { id: string; workspace_id: string },
    scope: AccessibleProjectScope,
  ): boolean {
    return (
      scope.fullAccessWorkspaceIds.has(project.workspace_id) ||
      scope.memberProjectIds.has(project.id)
    );
  }

  async resolveProject(
    identifier: string,
    options: ResolveProjectOptions = {},
  ): Promise<Project | null> {
    const trimmed = identifier?.trim();
    if (!trimmed) {
      return null;
    }

    if (this.isUuid(trimmed)) {
      return this.projectRepository.findOne({ where: { id: trimmed } });
    }

    const normalizedKey = trimmed.toUpperCase();

    // 1. Ưu tiên giải mã key trong đúng ngữ cảnh workspace (tránh xung đột key liên Workspace)
    const wsHint = options.workspaceId || options.workspaceSlug;
    if (wsHint) {
      const resolvedWsId = await this.resolveWorkspaceId(wsHint);
      if (resolvedWsId) {
        const scopedProject = await this.projectRepository.findOne({
          where: { workspace_id: resolvedWsId, key: normalizedKey },
        });
        if (scopedProject) {
          return scopedProject;
        }
      }
    }

    // 2. Fallback khi không có ngữ cảnh workspace (không bao giờ truy vấn id với chuỗi không phải UUID -> tránh 22P02)
    const matches = await this.projectRepository.find({
      where: { key: normalizedKey },
    });

    if (matches.length === 0) {
      return null;
    }

    if (matches.length === 1) {
      return matches[0];
    }

    if (options.userId) {
      const scope = await this.getAccessibleProjectScope(
        options.userId,
        matches.map((m) => m.workspace_id),
      );
      const accessibleMatches = matches.filter((m) => this.canSeeProject(m, scope));
      if (accessibleMatches.length === 1) {
        return accessibleMatches[0];
      }
      if (accessibleMatches.length === 0) {
        // Trả về 1 dự án để assertProjectAccess ném 403 chuẩn xác, không lộ số lượng dự án ở tenant khác
        return matches[0];
      }
    }

    throw new BadRequestException(
      `Mã dự án "${normalizedKey}" tồn tại ở nhiều không gian làm việc. Vui lòng cung cấp thêm định danh không gian làm việc (X-Workspace-Slug) hoặc sử dụng UUID dự án!`,
    );
  }

  async assertProjectAccess(
    userId: string,
    project: Project,
    requiredPermissions: string[],
  ): Promise<ProjectAccessContext> {
    // 1. Kiểm tra quyền cấp Workspace (nếu user là thành viên Workspace cha)
    const workspaceAccess = await this.getWorkspaceAccess(userId, project.workspace_id);

    // 2. Workspace OWNER / WORKSPACE_ADMIN có toàn quyền trên mọi dự án thuộc Workspace
    if (workspaceAccess?.isWorkspaceAdmin) {
      return {
        project,
        workspaceAccess,
        projectMember: null,
        isWorkspaceAdmin: true,
        permissions: new Set<string>(ALL_PROJECT_PERMISSIONS),
      };
    }

    // 3. Cho phép thành viên trực tiếp của Project (kể cả khách không thuộc Workspace cha)
    const projectMember = await this.projectMemberRepository.findOne({
      where: { project_id: project.id, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });

    if (!projectMember) {
      throw new ForbiddenException('Bạn không phải là thành viên của dự án này!');
    }

    const permissions = this.extractRolePermissions(projectMember);
    const hasAll = requiredPermissions.every((perm) => permissions.has(perm));
    if (!hasAll) {
      throw new ForbiddenException(
        'Bạn không có quyền thực hiện thao tác này trên dự án!',
      );
    }

    return {
      project,
      workspaceAccess: workspaceAccess ?? null,
      projectMember,
      isWorkspaceAdmin: false,
      permissions,
    };
  }
}
