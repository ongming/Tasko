import {
  Injectable,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Workspace } from './entities/workspace.entity.js';
import { WorkspaceMember } from './entities/workspace-member.entity.js';
import { User } from '../auth/entities/user.entity.js';
import { Role, RoleScope } from '../rbac/entities/role.entity.js';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';
import { StarredProject } from '../projects/entities/starred-project.entity.js';
import { Status, StatusCategory } from '../projects/entities/status.entity.js';
import { Sprint, SprintStatus } from '../sprints/entities/sprint.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import {
  ALL_PROJECT_PERMISSIONS,
  ALL_WORKSPACE_PERMISSIONS,
  ProjectAccessResolver,
} from '../rbac/project-access-resolver.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { CreateWorkspaceDto } from './dto/create-workspace.dto.js';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto.js';
import { WorkspaceRole } from './enums/workspace-role.enum.js';
import { WorkspaceResponseDto } from './dto/workspace-response.dto.js';
import {
  AddWorkspaceMemberDto,
  UpdateWorkspaceMemberRoleDto,
} from './dto/workspace-member.dto.js';

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Workspace)
    private readonly workspaceRepo: Repository<Workspace>,
    @InjectRepository(WorkspaceMember)
    private readonly memberRepo: Repository<WorkspaceMember>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
    @Optional()
    @InjectRepository(Project)
    private readonly projectRepo?: Repository<Project>,
    @Optional()
    @InjectRepository(Task)
    private readonly taskRepo?: Repository<Task>,
    @Optional()
    private readonly projectAccessResolver?: ProjectAccessResolver,
    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
    @Optional()
    @InjectRepository(Status)
    private readonly statusRepo?: Repository<Status>,
    @Optional()
    @InjectRepository(Sprint)
    private readonly sprintRepo?: Repository<Sprint>,
  ) {}

  private resolveMemberPermissions(member: WorkspaceMember): string[] {
    if (this.projectAccessResolver) {
      return this.projectAccessResolver.getWorkspaceEffectivePermissions(member);
    }

    const perms = new Set(
      member.roleEntity?.rolePermissions
        ?.map((rp) => rp.permission?.code)
        .filter((code): code is string => Boolean(code)) ?? [],
    );

    const isAdmin =
      member.role === WorkspaceRole.OWNER ||
      perms.has('WORKSPACE_ADMIN') ||
      (!member.roleEntity && member.role === WorkspaceRole.ADMIN);

    if (isAdmin) {
      for (const code of ALL_WORKSPACE_PERMISSIONS) perms.add(code);
      for (const code of ALL_PROJECT_PERMISSIONS) perms.add(code);
    }

    return Array.from(perms);
  }

  /**
   * Tạo Workspace mới trong Transaction nguyên tử
   */
  async create(userId: string, dto: CreateWorkspaceDto): Promise<WorkspaceResponseDto> {
    const slug = dto.slug.toLowerCase().trim();

    // 1. Kiểm tra tính duy nhất của slug
    const existing = await this.workspaceRepo.findOne({
      where: { slug },
    });
    if (existing) {
      throw new ConflictException(
        `Đường dẫn định danh (slug) "${slug}" đã tồn tại. Vui lòng chọn slug khác.`,
      );
    }

    // 2. Chạy Database Transaction đảm bảo tạo Workspace và gán quyền OWNER cho Creator
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 2.1. Lưu bản ghi Workspace
      const workspace = queryRunner.manager.create(Workspace, {
        name: dto.name.trim(),
        slug,
        description: dto.description?.trim() || null,
        owner_id: userId,
      });
      const savedWorkspace = await queryRunner.manager.save(workspace);

      // 2.2. Gán Creator làm OWNER trong workspace_members kèm roleId (ADMIN cấp WORKSPACE)
      const adminRole = await queryRunner.manager.findOne(Role, {
        where: { name: 'ADMIN', scope: RoleScope.WORKSPACE },
      });

      const member = queryRunner.manager.create(WorkspaceMember, {
        workspace_id: savedWorkspace.id,
        user_id: userId,
        role: WorkspaceRole.OWNER,
        roleId: adminRole ? adminRole.id : null,
      });
      await queryRunner.manager.save(member);

      await queryRunner.commitTransaction();

      return {
        id: savedWorkspace.id,
        name: savedWorkspace.name,
        slug: savedWorkspace.slug,
        description: savedWorkspace.description,
        role: WorkspaceRole.OWNER,
        permissions: [...ALL_WORKSPACE_PERMISSIONS, ...ALL_PROJECT_PERMISSIONS],
        ownerId: savedWorkspace.owner_id,
        memberCount: 1,
        createdAt: savedWorkspace.created_at,
        updatedAt: savedWorkspace.updated_at,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Lấy danh sách tất cả các Workspace mà User là thành viên
   */
  async findAllByUser(userId: string): Promise<WorkspaceResponseDto[]> {
    const memberships = await this.memberRepo.find({
      where: { user_id: userId },
      relations: {
        workspace: true,
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
      order: { joined_at: 'DESC' },
    });

    const countMap = new Map<string, number>();
    const memberWsIds = new Set(memberships.map((m) => m.workspace.id));
    const guestWorkspacesMap = new Map<string, Workspace>();

    const projectMemberRepo = this.dataSource?.getRepository?.(ProjectMember);
    if (projectMemberRepo) {
      const projMemberships = await projectMemberRepo.find({
        where: { user_id: userId },
        relations: { project: { workspace: true } },
      });
      for (const pm of projMemberships || []) {
        const ws = pm.project?.workspace;
        if (pm.project && !pm.project.deleted_at && ws && !memberWsIds.has(ws.id)) {
          guestWorkspacesMap.set(ws.id, ws);
        }
      }
    }

    const wsIds = [...memberWsIds, ...guestWorkspacesMap.keys()];
    if (wsIds.length > 0 && typeof this.memberRepo.createQueryBuilder === 'function') {
      const rows = await this.memberRepo
        .createQueryBuilder('wm')
        .select('wm.workspace_id', 'workspaceId')
        .addSelect('COUNT(*)', 'cnt')
        .where('wm.workspace_id IN (:...wsIds)', { wsIds })
        .groupBy('wm.workspace_id')
        .getRawMany<{ workspaceId: string; cnt: string }>();
      for (const r of rows) {
        countMap.set(r.workspaceId, Number(r.cnt) || 1);
      }
    }

    return [
      ...memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        description: m.workspace.description,
        role: m.role,
        permissions: this.resolveMemberPermissions(m),
        ownerId: m.workspace.owner_id,
        memberCount: countMap.get(m.workspace.id) ?? 1,
        createdAt: m.workspace.created_at,
        updatedAt: m.workspace.updated_at,
      })),
      ...Array.from(guestWorkspacesMap.values()).map((ws) => ({
        id: ws.id,
        name: ws.name,
        slug: ws.slug,
        description: ws.description,
        role: WorkspaceRole.MEMBER,
        permissions: ['WORKSPACE_PROJECT_VIEW'],
        ownerId: ws.owner_id,
        memberCount: countMap.get(ws.id) ?? 1,
        createdAt: ws.created_at,
        updatedAt: ws.updated_at,
      })),
    ];
  }

  /**
   * Tìm kiếm toàn cục trên TẤT CẢ Workspace mà user đang là thành viên (tôn trọng Project Private)
   */
  async searchAllForUser(userId: string, query: string) {
    const q = (query || '').trim();
    if (!q) {
      return { projects: [], tasks: [], members: [] };
    }

    const memberships = await this.memberRepo.find({
      where: { user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });
    let wsIds = memberships.map((m) => m.workspace_id);
    const fullAccessWsIds: string[] = [];
    let memberProjectIds: string[] = [];

    if (this.projectAccessResolver) {
      const scope = await this.projectAccessResolver.getAccessibleProjectScope(userId);
      wsIds = scope.workspaceIds;
      fullAccessWsIds.push(...Array.from(scope.fullAccessWorkspaceIds));
      memberProjectIds = Array.from(scope.memberProjectIds);
    } else {
      for (const m of memberships) {
        const perms = this.resolveMemberPermissions(m);
        if (
          m.role === WorkspaceRole.OWNER ||
          m.role === WorkspaceRole.ADMIN ||
          perms.includes('WORKSPACE_ADMIN') ||
          !m.role
        ) {
          fullAccessWsIds.push(m.workspace_id);
        }
      }
    }

    if (wsIds.length === 0) {
      return { projects: [], tasks: [], members: [] };
    }

    const canQueryProjects = fullAccessWsIds.length > 0 || memberProjectIds.length > 0;
    const escaped = q.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escaped}%`;

    const buildProjectVisibilityPredicate = (projectAlias: string) => {
      if (fullAccessWsIds.length > 0 && memberProjectIds.length > 0) {
        return {
          clause: `(${projectAlias}.workspace_id IN (:...fullAccessWsIds) OR ${projectAlias}.id IN (:...memberProjectIds))`,
          params: { fullAccessWsIds, memberProjectIds },
        };
      }
      if (fullAccessWsIds.length > 0) {
        return {
          clause: `${projectAlias}.workspace_id IN (:...fullAccessWsIds)`,
          params: { fullAccessWsIds },
        };
      }
      return {
        clause: `${projectAlias}.id IN (:...memberProjectIds)`,
        params: { memberProjectIds },
      };
    };

    const projectFilter = canQueryProjects ? buildProjectVisibilityPredicate('project') : null;

    const [projects, tasks, members] = await Promise.all([
      canQueryProjects &&
      projectFilter &&
      this.projectRepo &&
      typeof this.projectRepo.createQueryBuilder === 'function'
        ? this.projectRepo
            .createQueryBuilder('project')
            .leftJoinAndSelect('project.workspace', 'workspace')
            .where(projectFilter.clause, projectFilter.params)
            .andWhere('(project.name ILIKE :q OR project.key ILIKE :q)', { q: likePattern })
            .orderBy('project.updated_at', 'DESC')
            .take(5)
            .getMany()
        : Promise.resolve([]),
      canQueryProjects &&
      projectFilter &&
      this.taskRepo &&
      typeof this.taskRepo.createQueryBuilder === 'function'
        ? this.taskRepo
            .createQueryBuilder('task')
            .innerJoinAndSelect('task.project', 'project')
            .leftJoinAndSelect('project.workspace', 'workspace')
            .leftJoinAndSelect('task.status', 'status')
            .leftJoinAndSelect('task.type', 'type')
            .where(projectFilter.clause, projectFilter.params)
            .andWhere('(task.title ILIKE :q OR task.task_key ILIKE :q)', { q: likePattern })
            .orderBy('task.updated_at', 'DESC')
            .take(6)
            .getMany()
        : Promise.resolve([]),
      typeof this.memberRepo.createQueryBuilder === 'function'
        ? this.memberRepo
            .createQueryBuilder('wm')
            .innerJoinAndSelect('wm.user', 'user')
            .leftJoinAndSelect('wm.workspace', 'workspace')
            .where('wm.workspace_id IN (:...wsIds)', { wsIds })
            .andWhere('(user.full_name ILIKE :q OR user.email ILIKE :q)', { q: likePattern })
            .take(10)
            .getMany()
        : Promise.resolve([]),
    ]);

    const seenUserIds = new Set<string>();
    const uniqueMembers = members.filter((m) => {
      if (seenUserIds.has(m.user_id)) return false;
      seenUserIds.add(m.user_id);
      return true;
    }).slice(0, 5);

    return {
      projects: projects.map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
        color: p.color,
        workspaceSlug: p.workspace?.slug || '',
        workspaceName: p.workspace?.name || '',
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        taskKey: t.task_key,
        title: t.title,
        projectKey: t.project?.key || '',
        projectName: t.project?.name || '',
        workspaceSlug: t.project?.workspace?.slug || '',
        workspaceName: t.project?.workspace?.name || '',
        status: t.status
          ? { name: t.status.name, category: t.status.category, color: t.status.color }
          : null,
        type: t.type
          ? { name: t.type.name, icon: t.type.icon, color: t.type.color }
          : null,
      })),
      members: uniqueMembers.map((m) => ({
        userId: m.user_id,
        fullName: m.user?.full_name || '',
        email: m.user?.email || '',
        avatarUrl: m.user?.avatar_url || null,
        role: m.role,
        workspaceSlug: m.workspace?.slug || '',
        workspaceName: m.workspace?.name || '',
      })),
    };
  }

  /**
   * Tìm kiếm toàn cục (Dự án, Công việc, Thành viên) trong phạm vi một Workspace
   */
  async searchInWorkspace(userId: string, slug: string, query: string) {
    const workspace = await this.workspaceRepo.findOne({
      where: { slug: slug.toLowerCase().trim() },
    });
    if (!workspace) {
      throw new NotFoundException(`Không tìm thấy không gian làm việc với slug "${slug}"`);
    }

    const membership = await this.memberRepo.findOne({
      where: { workspace_id: workspace.id, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });
    if (!membership) {
      throw new ForbiddenException('Bạn không có quyền tìm kiếm trong không gian làm việc này');
    }

    const q = (query || '').trim();
    if (!q) {
      return { projects: [], tasks: [], members: [] };
    }

    let isFullAccess = false;
    let memberProjectIds: string[] = [];
    if (this.projectAccessResolver) {
      const scope = await this.projectAccessResolver.getAccessibleProjectScope(userId, [
        workspace.id,
      ]);
      isFullAccess = scope.fullAccessWorkspaceIds.has(workspace.id);
      memberProjectIds = Array.from(scope.memberProjectIds);
    } else {
      const perms = this.resolveMemberPermissions(membership);
      isFullAccess =
        membership.role === WorkspaceRole.OWNER ||
        membership.role === WorkspaceRole.ADMIN ||
        perms.includes('WORKSPACE_ADMIN') ||
        !membership.role;
    }

    const canQueryProjects = isFullAccess || memberProjectIds.length > 0;
    const escaped = q.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escaped}%`;

    const [projects, tasks, members] = await Promise.all([
      canQueryProjects &&
      this.projectRepo &&
      typeof this.projectRepo.createQueryBuilder === 'function'
        ? (() => {
            const qb = this.projectRepo
              .createQueryBuilder('project')
              .where('project.workspace_id = :wsId', { wsId: workspace.id });
            if (!isFullAccess) {
              qb.andWhere('project.id IN (:...memberProjectIds)', { memberProjectIds });
            }
            return qb
              .andWhere('(project.name ILIKE :q OR project.key ILIKE :q)', { q: likePattern })
              .orderBy('project.updated_at', 'DESC')
              .take(5)
              .getMany();
          })()
        : Promise.resolve([]),
      canQueryProjects &&
      this.taskRepo &&
      typeof this.taskRepo.createQueryBuilder === 'function'
        ? (() => {
            const qb = this.taskRepo
              .createQueryBuilder('task')
              .innerJoinAndSelect('task.project', 'project')
              .leftJoinAndSelect('task.status', 'status')
              .leftJoinAndSelect('task.type', 'type')
              .where('project.workspace_id = :wsId', { wsId: workspace.id });
            if (!isFullAccess) {
              qb.andWhere('project.id IN (:...memberProjectIds)', { memberProjectIds });
            }
            return qb
              .andWhere('(task.title ILIKE :q OR task.task_key ILIKE :q)', { q: likePattern })
              .orderBy('task.updated_at', 'DESC')
              .take(5)
              .getMany();
          })()
        : Promise.resolve([]),
      typeof this.memberRepo.createQueryBuilder === 'function'
        ? this.memberRepo
            .createQueryBuilder('wm')
            .innerJoinAndSelect('wm.user', 'user')
            .where('wm.workspace_id = :wsId', { wsId: workspace.id })
            .andWhere('(user.full_name ILIKE :q OR user.email ILIKE :q)', { q: likePattern })
            .take(5)
            .getMany()
        : Promise.resolve([]),
    ]);

    return {
      projects: projects.map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
        color: p.color,
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        taskKey: t.task_key,
        title: t.title,
        projectKey: t.project?.key || '',
        projectName: t.project?.name || '',
        status: t.status
          ? { name: t.status.name, category: t.status.category, color: t.status.color }
          : null,
        type: t.type
          ? { name: t.type.name, icon: t.type.icon, color: t.type.color }
          : null,
      })),
      members: members.map((m) => ({
        userId: m.user_id,
        fullName: m.user?.full_name || '',
        email: m.user?.email || '',
        avatarUrl: m.user?.avatar_url || null,
        role: m.role,
      })),
    };
  }

  /**
   * Lấy chi tiết Workspace theo slug và kiểm tra quyền truy cập
   */
  async findBySlug(userId: string, slug: string): Promise<WorkspaceResponseDto> {
    const workspace = await this.workspaceRepo.findOne({
      where: { slug: slug.toLowerCase().trim() },
    });

    if (!workspace) {
      throw new NotFoundException(`Không tìm thấy không gian làm việc với slug "${slug}"`);
    }

    const membership = await this.memberRepo.findOne({
      where: { workspace_id: workspace.id, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });

    if (!membership) {
      const projectMemberRepo = this.dataSource?.getRepository?.(ProjectMember);
      const guestProjectMemberships = projectMemberRepo
        ? await projectMemberRepo.find({
            where: { user_id: userId },
            relations: { project: true },
          })
        : [];
      const hasDirectProjectAccess = (guestProjectMemberships || []).some(
        (pm) => pm.project && !pm.project.deleted_at && pm.project.workspace_id === workspace.id,
      );

      if (!hasDirectProjectAccess) {
        throw new ForbiddenException('Bạn không có quyền truy cập vào không gian làm việc này');
      }

      const memberCount = await this.memberRepo.count({
        where: { workspace_id: workspace.id },
      });

      return {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        description: workspace.description,
        role: WorkspaceRole.MEMBER,
        permissions: ['WORKSPACE_PROJECT_VIEW'],
        ownerId: workspace.owner_id,
        memberCount: memberCount || 1,
        createdAt: workspace.created_at,
        updatedAt: workspace.updated_at,
      };
    }

    const memberCount = await this.memberRepo.count({
      where: { workspace_id: workspace.id },
    });

    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      description: workspace.description,
      role: membership.role,
      permissions: this.resolveMemberPermissions(membership),
      ownerId: workspace.owner_id,
      memberCount,
      createdAt: workspace.created_at,
      updatedAt: workspace.updated_at,
    };
  }

  /**
   * Cập nhật thông tin Workspace (Tên, Mô tả)
   */
  async update(wsId: string, userId: string, dto: UpdateWorkspaceDto): Promise<WorkspaceResponseDto> {
    const workspace = await this.workspaceRepo.findOne({
      where: { id: wsId },
    });
    if (!workspace) {
      throw new NotFoundException('Không tìm thấy không gian làm việc!');
    }

    const membership = await this.memberRepo.findOne({
      where: { workspace_id: wsId, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });
    if (!membership) {
      throw new ForbiddenException('Bạn không có quyền truy cập không gian làm việc này!');
    }
    const canManage =
      membership.role === WorkspaceRole.OWNER ||
      membership.role === WorkspaceRole.ADMIN ||
      membership.roleEntity?.name === 'ADMIN';

    if (!canManage) {
      throw new ForbiddenException('Chỉ Quản trị viên hoặc Chủ sở hữu mới được cập nhật không gian làm việc!');
    }

    if (dto.name !== undefined) {
      workspace.name = dto.name.trim();
    }
    if (dto.description !== undefined) {
      workspace.description = dto.description.trim() || null;
    }

    const saved = await this.workspaceRepo.save(workspace);
    const memberCount = await this.memberRepo.count({
      where: { workspace_id: wsId },
    });

    return {
      id: saved.id,
      name: saved.name,
      slug: saved.slug,
      description: saved.description,
      role: membership.role,
      permissions: this.resolveMemberPermissions(membership),
      ownerId: saved.owner_id,
      memberCount,
      createdAt: saved.created_at,
      updatedAt: saved.updated_at,
    };
  }

  /**
   * Lấy danh sách thành viên của Workspace
   */
  async getMembers(wsId: string) {
    const [workspace, members] = await Promise.all([
      this.workspaceRepo.findOne({
        where: { id: wsId },
        select: { id: true, owner_id: true },
      }),
      this.memberRepo.find({
        where: { workspace_id: wsId },
        relations: { user: true, roleEntity: true },
        order: { joined_at: 'ASC' },
      }),
    ]);

    return members.map((m) => {
      const isOwner =
        m.role === WorkspaceRole.OWNER ||
        (Boolean(workspace?.owner_id) && workspace?.owner_id === m.user_id);

      return {
        id: m.id,
        userId: m.user_id,
        user: {
          id: m.user.id,
          email: m.user.email,
          fullName: m.user.full_name,
          avatarUrl: m.user.avatar_url,
        },
        roleId: m.roleId,
        role: isOwner
          ? { id: m.roleEntity?.id ?? m.roleId ?? null, name: WorkspaceRole.OWNER }
          : m.roleEntity
            ? { id: m.roleEntity.id, name: m.roleEntity.name }
            : { id: null, name: m.role },
        joinedAt: m.joined_at,
      };
    });
  }

  /**
   * Thêm thành viên mới vào Workspace
   */
  async addMember(wsId: string, dto: AddWorkspaceMemberDto) {
    const role = await this.roleRepo.findOne({
      where: { id: dto.roleId, scope: RoleScope.WORKSPACE },
    });
    if (!role) {
      throw new BadRequestException('Vai trò không hợp lệ cho Không gian làm việc!');
    }

    const user = await this.userRepo.findOne({
      where: { email: dto.email.toLowerCase().trim() },
    });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng với email này!');
    }

    const existing = await this.memberRepo.findOne({
      where: { workspace_id: wsId, user_id: user.id },
    });
    if (existing) {
      throw new ConflictException('Người dùng đã là thành viên của không gian làm việc!');
    }

    const memberRoleEnum =
      role.name === 'ADMIN' ? WorkspaceRole.ADMIN : WorkspaceRole.MEMBER;

    const newMember = this.memberRepo.create({
      workspace_id: wsId,
      user_id: user.id,
      roleId: role.id,
      role: memberRoleEnum,
    });
    const saved = await this.memberRepo.save(newMember);

    return {
      id: saved.id,
      userId: user.id,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        avatarUrl: user.avatar_url,
      },
      roleId: role.id,
      role: { id: role.id, name: role.name },
      joinedAt: saved.joined_at,
    };
  }

  /**
   * Đổi vai trò của thành viên trong Workspace (bảo vệ tuyệt đối Chủ sở hữu Workspace)
   */
  async updateMemberRole(
    wsId: string,
    targetUserId: string,
    dto: UpdateWorkspaceMemberRoleDto,
  ) {
    const [workspace, member] = await Promise.all([
      this.workspaceRepo.findOne({ where: { id: wsId } }),
      this.memberRepo.findOne({
        where: { workspace_id: wsId, user_id: targetUserId },
        relations: { roleEntity: true },
      }),
    ]);
    if (!member) {
      throw new NotFoundException('Thành viên không tồn tại trong không gian làm việc!');
    }

    if ((workspace && workspace.owner_id === targetUserId) || member.role === WorkspaceRole.OWNER) {
      throw new ForbiddenException(
        'Không thể thay đổi vai trò của Chủ sở hữu không gian làm việc!',
      );
    }

    const newRole = await this.roleRepo.findOne({
      where: { id: dto.roleId, scope: RoleScope.WORKSPACE },
    });
    if (!newRole) {
      throw new BadRequestException('Vai trò mới không hợp lệ cho Không gian làm việc!');
    }

    const isCurrentAdmin =
      member.roleEntity?.name === 'ADMIN' ||
      member.role === WorkspaceRole.ADMIN;

    if (isCurrentAdmin && newRole.name !== 'ADMIN') {
      const allMembers = await this.memberRepo.find({
        where: { workspace_id: wsId },
        relations: { roleEntity: true },
      });
      const adminCount = allMembers.filter(
        (m) =>
          m.roleEntity?.name === 'ADMIN' ||
          m.role === WorkspaceRole.ADMIN ||
          m.role === WorkspaceRole.OWNER,
      ).length;

      if (adminCount <= 1) {
        throw new BadRequestException(
          'Không thể hạ vai trò Quản trị viên duy nhất của Không gian làm việc!',
        );
      }
    }

    member.roleId = newRole.id;
    member.roleEntity = newRole;
    member.role =
      newRole.name === 'ADMIN' ? WorkspaceRole.ADMIN : WorkspaceRole.MEMBER;
    await this.memberRepo.save(member);

    return {
      id: member.id,
      userId: member.user_id,
      roleId: newRole.id,
      role: { id: newRole.id, name: newRole.name },
    };
  }

  /**
   * Xóa thành viên khỏi Workspace (bảo vệ OWNER, cascade xóa project_members & starred_projects, evict socket)
   */
  async removeMember(wsId: string, targetUserId: string) {
    const [workspace, member] = await Promise.all([
      this.workspaceRepo.findOne({ where: { id: wsId } }),
      this.memberRepo.findOne({
        where: { workspace_id: wsId, user_id: targetUserId },
        relations: { roleEntity: true },
      }),
    ]);
    if (!member) {
      throw new NotFoundException('Thành viên không tồn tại trong không gian làm việc!');
    }

    if ((workspace && workspace.owner_id === targetUserId) || member.role === WorkspaceRole.OWNER) {
      throw new ForbiddenException(
        'Không thể xóa Chủ sở hữu khỏi không gian làm việc!',
      );
    }

    const isCurrentAdmin =
      member.roleEntity?.name === 'ADMIN' ||
      member.role === WorkspaceRole.ADMIN;

    if (isCurrentAdmin) {
      const allMembers = await this.memberRepo.find({
        where: { workspace_id: wsId },
        relations: { roleEntity: true },
      });
      const adminCount = allMembers.filter(
        (m) =>
          m.roleEntity?.name === 'ADMIN' ||
          m.role === WorkspaceRole.ADMIN ||
          m.role === WorkspaceRole.OWNER,
      ).length;

      if (adminCount <= 1) {
        throw new BadRequestException(
          'Không thể xóa Quản trị viên duy nhất của Không gian làm việc!',
        );
      }
    }

    let affectedProjectIds: string[] = [];

    if (typeof this.dataSource?.transaction === 'function') {
      await this.dataSource.transaction(async (manager) => {
        const wsProjects = await manager.find(Project, {
          where: { workspace_id: wsId },
          select: { id: true },
          withDeleted: true,
        });
        affectedProjectIds = (wsProjects || []).map((p) => p.id);

        if (affectedProjectIds.length > 0) {
          await manager.delete(ProjectMember, {
            user_id: targetUserId,
            project_id: In(affectedProjectIds),
          });
          await manager.delete(StarredProject, {
            userId: targetUserId,
            projectId: In(affectedProjectIds),
          });
        }

        await manager.delete(WorkspaceMember, { id: member.id });
      });
    } else {
      await this.memberRepo.remove(member);
    }

    if (affectedProjectIds.length > 0) {
      await this.realtimeGateway
        ?.evictUserFromProjects(targetUserId, affectedProjectIds)
        .catch(() => undefined);
    }

    return { success: true, message: 'Đã xóa thành viên khỏi không gian làm việc thành công!' };
  }

  /**
   * Xóa vĩnh viễn Workspace cùng toàn bộ dữ liệu phụ thuộc trong Transaction nguyên tử
   * Chỉ chủ sở hữu (owner_id) mới có quyền thực hiện
   */
  async remove(
    wsId: string,
    userId: string,
  ): Promise<{ success: boolean; message: string }> {
    const workspace = await this.workspaceRepo.findOne({
      where: { id: wsId },
    });
    if (!workspace) {
      throw new NotFoundException('Không tìm thấy Workspace');
    }

    if (workspace.owner_id !== userId) {
      throw new ForbiddenException(
        'Chỉ chủ sở hữu Workspace mới có quyền xóa không gian làm việc này',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      // Lấy tất cả dự án thuộc Workspace (bao gồm cả soft-deleted) để xóa theo đúng thứ tự FK
      const projects = await manager.find(Project, {
        where: { workspace_id: wsId },
        select: { id: true },
        withDeleted: true,
      });
      const projectIds = projects.map((p) => p.id);

      if (projectIds.length > 0) {
        // Xóa tasks trước để tránh lỗi 23503 do tasks.status_id có ON DELETE RESTRICT
        await manager.delete(Task, { project_id: In(projectIds) });
        // Xóa toàn bộ projects (cascade project_members, statuses, work_types, workflows, sprints, custom_fields)
        await manager.delete(Project, { workspace_id: wsId });
      }

      // Xóa toàn bộ thành viên Workspace
      await manager.delete(WorkspaceMember, { workspace_id: wsId });

      // Xóa bản ghi Workspace
      await manager.delete(Workspace, { id: wsId });
    });

    return {
      success: true,
      message: 'Đã xóa không gian làm việc thành công',
    };
  }

  private toOffsetDateKey(date: Date, offsetMinutes: number): string {
    const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private extractCalendarDateKey(
    input: Date | string | null | undefined,
    offsetMinutes: number,
  ): string | null {
    if (!input) return null;
    if (typeof input === 'string') {
      const trimmed = input.trim();
      const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.\d+)?(?:Z|[+-]00:00)$)/.exec(
        trimmed,
      );
      if (match) {
        return `${match[1]}-${match[2]}-${match[3]}`;
      }
      const parsed = new Date(trimmed);
      if (Number.isNaN(parsed.getTime())) return null;
      return this.toOffsetDateKey(parsed, offsetMinutes);
    }
    if (Number.isNaN(input.getTime())) return null;
    if (
      input.getUTCHours() === 0 &&
      input.getUTCMinutes() === 0 &&
      input.getUTCSeconds() === 0 &&
      input.getUTCMilliseconds() === 0
    ) {
      const y = input.getUTCFullYear();
      const m = String(input.getUTCMonth() + 1).padStart(2, '0');
      const d = String(input.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return this.toOffsetDateKey(input, offsetMinutes);
  }

  private dateKeyToDayIndex(key: string): number {
    const [y, m, d] = key.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  }

  private dayIndexToDateKey(dayIndex: number): string {
    const dt = new Date(dayIndex * 86_400_000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private formatWorkspaceRoleLabel(roleName?: string | null, legacyRole?: WorkspaceRole): string {
    const upper = (legacyRole === WorkspaceRole.OWNER ? 'OWNER' : roleName || legacyRole || '').toUpperCase();
    if (upper === 'OWNER') return 'Chủ sở hữu';
    if (upper === 'ADMIN') return 'Quản trị';
    if (upper === 'VIEWER') return 'Chỉ xem';
    return 'Thành viên';
  }

  private mapOverviewPriority(priority?: string | null): 'high' | 'medium' | 'low' {
    const p = (priority || '').toUpperCase();
    if (p === 'URGENT' || p === 'HIGH') return 'high';
    if (p === 'LOW') return 'low';
    return 'medium';
  }

  /**
   * GET /api/v1/workspaces/:wsId/overview
   * Tổng hợp toàn bộ dữ liệu trang Tổng quan trong 1 endpoint duy nhất (khử N+1 requests),
   * tuân thủ cô lập Project Private (P0), tách Scrum/Scrumban/Kanban và tính năng suất theo completed_at.
   */
  async getOverview(userId: string, wsIdOrSlug: string, tzOffsetMinutes?: number) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      wsIdOrSlug,
    );
    const workspace = await this.workspaceRepo.findOne({
      where: isUuid ? { id: wsIdOrSlug } : { slug: wsIdOrSlug.toLowerCase().trim() },
    });
    if (!workspace) {
      throw new NotFoundException('Không tìm thấy không gian làm việc!');
    }

    const membership = await this.memberRepo.findOne({
      where: { workspace_id: workspace.id, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });
    if (!membership) {
      throw new ForbiddenException('Bạn không có quyền truy cập vào không gian làm việc này!');
    }

    const effectiveOffset =
      typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)
        ? Math.max(-720, Math.min(840, Math.trunc(tzOffsetMinutes)))
        : 420; // Mặc định UTC+7 (Việt Nam)

    const AVATAR_COLORS = [
      'bg-indigo-600',
      'bg-emerald-600',
      'bg-amber-600',
      'bg-rose-600',
      'bg-purple-600',
      'bg-sky-600',
    ];

    // 1. Xác định phạm vi dự án người dùng được phép xem (tuân thủ P0 Private Project)
    let isFullAccess = false;
    let memberProjectIds: string[] = [];
    if (this.projectAccessResolver) {
      const scope = await this.projectAccessResolver.getAccessibleProjectScope(userId, [
        workspace.id,
      ]);
      isFullAccess = scope.fullAccessWorkspaceIds.has(workspace.id);
      memberProjectIds = Array.from(scope.memberProjectIds);
    } else {
      const perms = this.resolveMemberPermissions(membership);
      isFullAccess =
        membership.role === WorkspaceRole.OWNER ||
        membership.role === WorkspaceRole.ADMIN ||
        perms.includes('WORKSPACE_ADMIN');
    }

    const canQueryProjects = isFullAccess || memberProjectIds.length > 0;

    // 2. Tải song song danh sách thành viên Workspace và danh sách dự án có quyền truy cập
    const [workspaceMembers, accessibleProjects] = await Promise.all([
      this.memberRepo.find({
        where: { workspace_id: workspace.id },
        relations: { user: true, roleEntity: true },
        order: { joined_at: 'ASC' },
      }),
      canQueryProjects && this.projectRepo
        ? (() => {
            const qb = this.projectRepo
              .createQueryBuilder('project')
              .where('project.workspace_id = :wsId', { wsId: workspace.id });
            if (!isFullAccess) {
              qb.andWhere('project.id IN (:...memberProjectIds)', { memberProjectIds });
            }
            return qb.orderBy('project.updated_at', 'DESC').getMany();
          })()
        : Promise.resolve([]),
    ]);

    const teamMembers = workspaceMembers.map((m, idx) => {
      const name = m.user?.full_name || m.user?.email || 'Thành viên';
      const isWsOwner = m.user_id === workspace.owner_id || m.role === WorkspaceRole.OWNER;
      return {
        id: m.user_id || m.id,
        name,
        email: m.user?.email,
        role: this.formatWorkspaceRoleLabel(
          m.roleEntity?.name,
          isWsOwner ? WorkspaceRole.OWNER : m.role,
        ),
        initials: name.slice(0, 2).toUpperCase(),
        bg: AVATAR_COLORS[idx % AVATAR_COLORS.length],
      };
    });

    const memberByUserId = new Map(workspaceMembers.map((m) => [m.user_id, m]));
    const projectIds = accessibleProjects.map((p) => p.id);

    const now = new Date();
    const todayKey = this.toOffsetDateKey(now, effectiveOffset);
    const todayDayIndex = this.dateKeyToDayIndex(todayKey);
    const velocityDateKeys: string[] = [];
    for (let offset = 4; offset >= 0; offset -= 1) {
      velocityDateKeys.push(this.dayIndexToDateKey(todayDayIndex - offset));
    }
    const velocityWindowStartUtc = new Date(now.getTime() - 6 * 86_400_000);

    let statuses: Status[] = [];
    let activeSprints: Sprint[] = [];
    let projectTaskAggRows: Array<{
      project_id: string;
      total_count: string;
      done_count: string;
      bugs_count: string;
    }> = [];
    let sprintAggRows: Array<{
      sprint_id: string;
      task_count: string;
      completed_task_count: string;
      total_points: string;
      completed_points: string;
    }> = [];
    let completedVelocityTasks: Array<{ completed_at: Date | null }> = [];
    let myTaskEntities: Task[] = [];
    const writableProjectIds = new Set<string>();

    if (projectIds.length > 0) {
      const statusRepository = this.statusRepo ?? this.dataSource.getRepository(Status);
      const sprintRepository = this.sprintRepo ?? this.dataSource.getRepository(Sprint);
      const projectMemberRepository =
        typeof this.dataSource?.getRepository === 'function'
          ? this.dataSource.getRepository(ProjectMember)
          : null;

      const [
        loadedStatuses,
        loadedActiveSprints,
        loadedProjAgg,
        loadedVelocityTasks,
        loadedMyTasks,
        loadedProjectMemberships,
      ] = await Promise.all([
          statusRepository
            .createQueryBuilder('status')
            .where('status.project_id IN (:...projectIds)', { projectIds })
            .orderBy('status.position', 'ASC')
            .getMany(),
          sprintRepository
            .createQueryBuilder('sprint')
            .where('sprint.project_id IN (:...projectIds)', { projectIds })
            .andWhere('sprint.status = :activeStatus', { activeStatus: SprintStatus.ACTIVE })
            .orderBy('sprint.position', 'ASC')
            .getMany(),
          this.taskRepo
            ? this.taskRepo
                .createQueryBuilder('task')
                .leftJoin('task.status', 'status')
                .leftJoin('task.type', 'type')
                .select('task.project_id', 'project_id')
                .addSelect('COUNT(task.id)', 'total_count')
                .addSelect(
                  `SUM(CASE WHEN status.category = '${StatusCategory.DONE}' THEN 1 ELSE 0 END)`,
                  'done_count',
                )
                .addSelect(
                  `SUM(CASE WHEN status.category != '${StatusCategory.DONE}' AND LOWER(COALESCE(type.name, '')) LIKE '%bug%' THEN 1 ELSE 0 END)`,
                  'bugs_count',
                )
                .where('task.project_id IN (:...projectIds)', { projectIds })
                .andWhere('(type.is_module IS NULL OR type.is_module = false)')
                .groupBy('task.project_id')
                .getRawMany<{
                  project_id: string;
                  total_count: string;
                  done_count: string;
                  bugs_count: string;
                }>()
            : Promise.resolve([]),
          this.taskRepo
            ? this.taskRepo
                .createQueryBuilder('task')
                .innerJoin('task.status', 'status')
                .leftJoin('task.type', 'type')
                .select('task.completed_at', 'completed_at')
                .where('task.project_id IN (:...projectIds)', { projectIds })
                .andWhere('status.category = :doneCategory', { doneCategory: StatusCategory.DONE })
                .andWhere('task.completed_at IS NOT NULL')
                .andWhere('task.completed_at >= :windowStart', {
                  windowStart: velocityWindowStartUtc,
                })
                .andWhere('(type.is_module IS NULL OR type.is_module = false)')
                .getRawMany<{ completed_at: Date | null }>()
            : Promise.resolve([]),
          this.taskRepo
            ? this.taskRepo
                .createQueryBuilder('task')
                .leftJoinAndSelect('task.status', 'status')
                .leftJoinAndSelect('task.type', 'type')
                .leftJoinAndSelect('task.assignee', 'assignee')
                .where('task.project_id IN (:...projectIds)', { projectIds })
                .andWhere('task.assignee_id = :userId', { userId })
                .andWhere('(type.is_module IS NULL OR type.is_module = false)')
                .orderBy('task.due_date', 'ASC', 'NULLS LAST')
                .addOrderBy('task.updated_at', 'DESC')
                .take(200)
                .getMany()
            : Promise.resolve([]),
          !isFullAccess && projectMemberRepository
            ? projectMemberRepository.find({
                where: { user_id: userId, project_id: In(projectIds) },
                relations: {
                  roleEntity: {
                    rolePermissions: {
                      permission: true,
                    },
                  },
                },
              })
            : Promise.resolve([]),
        ]);

      for (const pm of loadedProjectMemberships || []) {
        const dbPerms =
          pm.roleEntity?.rolePermissions
            ?.map((rp) => rp.permission?.code)
            .filter((code): code is string => Boolean(code)) || [];
        const roleName = (pm.roleEntity?.name || pm.role || '').toUpperCase();
        const canWrite =
          dbPerms.length > 0
            ? dbPerms.includes('TASK_WRITE')
            : roleName === 'OWNER' || roleName === 'MEMBER';
        if (canWrite) {
          writableProjectIds.add(pm.project_id);
        }
      }

      statuses = loadedStatuses;
      activeSprints = loadedActiveSprints;
      projectTaskAggRows = loadedProjAgg;
      completedVelocityTasks = loadedVelocityTasks;
      myTaskEntities = loadedMyTasks;

      const activeSprintIds = activeSprints.map((s) => s.id);
      if (activeSprintIds.length > 0 && this.taskRepo) {
        sprintAggRows = await this.taskRepo
          .createQueryBuilder('task')
          .leftJoin('task.status', 'status')
          .leftJoin('task.type', 'type')
          .select('task.sprint_id', 'sprint_id')
          .addSelect('COUNT(task.id)', 'task_count')
          .addSelect(
            `SUM(CASE WHEN status.category = '${StatusCategory.DONE}' THEN 1 ELSE 0 END)`,
            'completed_task_count',
          )
          .addSelect('COALESCE(SUM(task.story_points), 0)', 'total_points')
          .addSelect(
            `COALESCE(SUM(CASE WHEN status.category = '${StatusCategory.DONE}' THEN task.story_points ELSE 0 END), 0)`,
            'completed_points',
          )
          .where('task.sprint_id IN (:...activeSprintIds)', { activeSprintIds })
          .andWhere('(type.is_module IS NULL OR type.is_module = false)')
          .groupBy('task.sprint_id')
          .getRawMany<{
            sprint_id: string;
            task_count: string;
            completed_task_count: string;
            total_points: string;
            completed_points: string;
          }>();
      }
    }

    const statusesByProject = new Map<string, Status[]>();
    for (const st of statuses) {
      const list = statusesByProject.get(st.project_id) ?? [];
      list.push(st);
      statusesByProject.set(st.project_id, list);
    }

    const activeSprintByProject = new Map<string, Sprint>();
    for (const sp of activeSprints) {
      if (!activeSprintByProject.has(sp.project_id)) {
        activeSprintByProject.set(sp.project_id, sp);
      }
    }

    const projectAggMap = new Map(
      projectTaskAggRows.map((row) => [
        row.project_id,
        {
          totalCount: Number(row.total_count) || 0,
          doneCount: Number(row.done_count) || 0,
          bugsCount: Number(row.bugs_count) || 0,
        },
      ]),
    );

    const sprintAggMap = new Map(
      sprintAggRows.map((row) => [
        row.sprint_id,
        {
          taskCount: Number(row.task_count) || 0,
          completedTaskCount: Number(row.completed_task_count) || 0,
          totalPoints: Number(row.total_points) || 0,
          completedPoints: Number(row.completed_points) || 0,
        },
      ]),
    );

    let scrumCount = 0;
    let scrumbanCount = 0;
    let kanbanCount = 0;

    const projectMetaById = new Map<
      string,
      {
        project: Project;
        supportsSprints: boolean;
        activeSprint: Sprint | null;
        doneStatusId?: string;
        todoStatusId?: string;
        boardRoute: string;
      }
    >();

    const activeSprintCandidates: Array<{
      id: string;
      name: string;
      projectName: string;
      completedPoints: number;
      totalPoints: number;
      completedTasks: number;
      totalTasks: number;
      daysLeft: number | null;
      endKey: string | null;
    }> = [];

    const mappedProjects = accessibleProjects.map((p) => {
      const rawMethod =
        (typeof p.settings?.method_id === 'string' ? p.settings.method_id : null) ||
        p.methodology ||
        'kanban';
      const methodLower = rawMethod.toLowerCase();
      const isScrumban = methodLower === 'scrumban';
      const isScrum = methodLower === 'scrum';
      const supportsSprints = isScrum || isScrumban;

      if (isScrumban) scrumbanCount += 1;
      else if (isScrum) scrumCount += 1;
      else kanbanCount += 1;

      const activeSprint = supportsSprints ? (activeSprintByProject.get(p.id) ?? null) : null;
      if (activeSprint) {
        const spAgg = sprintAggMap.get(activeSprint.id) ?? {
          taskCount: 0,
          completedTaskCount: 0,
          totalPoints: 0,
          completedPoints: 0,
        };
        const endKey = this.extractCalendarDateKey(activeSprint.end_date, effectiveOffset);
        const daysLeft = endKey ? this.dateKeyToDayIndex(endKey) - todayDayIndex : null;
        activeSprintCandidates.push({
          id: activeSprint.id,
          name: activeSprint.name,
          projectName: p.name,
          completedPoints: spAgg.completedPoints,
          totalPoints: spAgg.totalPoints,
          completedTasks: spAgg.completedTaskCount,
          totalTasks: spAgg.taskCount,
          daysLeft,
          endKey,
        });
      }

      const agg = projectAggMap.get(p.id) ?? { totalCount: 0, doneCount: 0, bugsCount: 0 };
      const progress = agg.totalCount > 0 ? Math.round((agg.doneCount / agg.totalCount) * 100) : 0;

      const projStatuses = statusesByProject.get(p.id) ?? [];
      const doneStatus = projStatuses.find((s) => s.category === StatusCategory.DONE);
      const todoStatus =
        projStatuses.find((s) => s.category === StatusCategory.TODO) ?? projStatuses[0];

      const boardRoute = `/${workspace.slug}/${p.key || p.id}/${supportsSprints && !activeSprint ? 'backlog' : 'board'}`;

      projectMetaById.set(p.id, {
        project: p,
        supportsSprints,
        activeSprint,
        doneStatusId: doneStatus?.id,
        todoStatusId: todoStatus?.id,
        boardRoute,
      });

      const ownerMember = p.owner_id ? memberByUserId.get(p.owner_id) : undefined;
      const leadName =
        ownerMember?.user?.full_name || ownerMember?.user?.email || 'Chủ dự án';

      return {
        id: p.id,
        code: p.key || 'PROJ',
        sprint: activeSprint
          ? activeSprint.name
          : supportsSprints
            ? 'Chưa chạy Sprint'
            : agg.totalCount > 0
              ? `${agg.totalCount - agg.doneCount} việc đang mở`
              : 'Chưa có công việc',
        statusTag: isScrumban ? 'Scrumban' : isScrum ? 'Scrum' : 'Kanban',
        statusColor: isScrumban
          ? ('purple' as const)
          : isScrum
            ? ('indigo' as const)
            : ('emerald' as const),
        title: p.name,
        description: p.description?.trim() || '',
        progress,
        tasksCount: agg.totalCount,
        doneCount: agg.doneCount,
        bugsCount: agg.bugsCount,
        lead: {
          name: leadName,
          initials: leadName.slice(0, 2).toUpperCase(),
          bg: p.color?.startsWith('#') ? 'bg-indigo-600' : p.color || 'bg-indigo-600',
        },
        boardRoute,
        canWriteTask: isFullAccess || p.owner_id === userId || writableProjectIds.has(p.id),
      };
    });

    // Chọn Sprint chính ưu tiên Sprint sắp hết hạn nhất
    activeSprintCandidates.sort((a, b) => {
      if (a.endKey && b.endKey) return a.endKey.localeCompare(b.endKey);
      if (a.endKey) return -1;
      if (b.endKey) return 1;
      return a.name.localeCompare(b.name);
    });
    const primaryActiveSprint = activeSprintCandidates[0] ?? null;

    // 3. Phân loại công việc cá nhân rạch ròi (today / in_progress / overdue / upcoming / completed)
    const myTasks = myTaskEntities
      .map((t) => {
        const meta = projectMetaById.get(t.project_id);
        if (!meta) return null;

        const isDone = t.status?.category === StatusCategory.DONE;
        const isInProgress = t.status?.category === StatusCategory.IN_PROGRESS;
        const dueKey = this.extractCalendarDateKey(t.due_date, effectiveOffset);

        let category: 'today' | 'in_progress' | 'overdue' | 'upcoming' | 'completed';
        if (isDone) {
          category = 'completed';
        } else if (dueKey && dueKey < todayKey) {
          category = 'overdue';
        } else if (dueKey && dueKey === todayKey) {
          category = 'today';
        } else if (isInProgress) {
          category = 'in_progress';
        } else {
          category = 'upcoming';
        }

        let dueTime = 'Chưa đặt hạn';
        if (dueKey) {
          if (dueKey === todayKey) {
            dueTime = 'Hôm nay';
          } else {
            const [, month, day] = dueKey.split('-');
            dueTime = `${day}/${month}`;
          }
        }

        const taskTargetView =
          meta.supportsSprints && !t.sprint_id ? 'backlog' : meta.supportsSprints && !meta.activeSprint ? 'backlog' : 'board';
        const taskBoardRoute = `/${workspace.slug}/${meta.project.key || meta.project.id}/${taskTargetView}?taskId=${encodeURIComponent(t.id)}`;
        const assigneeName = t.assignee?.full_name || t.assignee?.email || 'Tôi';

        return {
          id: t.id,
          key: t.task_key,
          title: t.title,
          project: meta.project.name,
          projectId: meta.project.id,
          boardRoute: taskBoardRoute,
          doneStatusId: meta.doneStatusId,
          todoStatusId: meta.todoStatusId,
          priority: this.mapOverviewPriority(t.priority),
          dueTime,
          assignee: {
            name: assigneeName,
            initials: assigneeName.slice(0, 2).toUpperCase(),
            bg: meta.project.color || 'bg-indigo-600',
          },
          completed: isDone,
          category,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    // 4. Tính năng suất 5 ngày gần nhất theo tasks.completed_at thật
    const completedCountByDateKey = new Map<string, number>();
    for (const row of completedVelocityTasks) {
      if (!row.completed_at) continue;
      const completedDate =
        row.completed_at instanceof Date ? row.completed_at : new Date(row.completed_at);
      if (Number.isNaN(completedDate.getTime())) continue;
      const key = this.toOffsetDateKey(completedDate, effectiveOffset);
      completedCountByDateKey.set(key, (completedCountByDateKey.get(key) ?? 0) + 1);
    }

    const dayLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
    const rawVelocity = velocityDateKeys.map((key, idx) => {
      const [y, m, d] = key.split('-').map(Number);
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const isToday = idx === velocityDateKeys.length - 1;
      return {
        day: isToday ? 'H.nay' : dayLabels[weekday],
        tasks: completedCountByDateKey.get(key) ?? 0,
        isToday,
      };
    });

    const maxVelocity = Math.max(...rawVelocity.map((v) => v.tasks), 0);
    const totalVelocity = rawVelocity.reduce((sum, v) => sum + v.tasks, 0);
    const velocity =
      totalVelocity > 0
        ? rawVelocity.map((v) => ({ ...v, isPeak: maxVelocity > 0 && v.tasks === maxVelocity }))
        : [];

    // 5. Tổng hợp KPIs
    const openMyTasks = myTasks.filter((t) => !t.completed);
    const dueTodayCount = myTasks.filter((t) => t.category === 'today').length;
    const highPriorityCount = openMyTasks.filter((t) => t.priority === 'high').length;
    const overdueCount = myTasks.filter((t) => t.category === 'overdue').length;

    const allTasksCount = mappedProjects.reduce((s, p) => s + p.tasksCount, 0);
    const allDoneCount = mappedProjects.reduce((s, p) => s + p.doneCount, 0);
    const overallTaskPercent =
      allTasksCount > 0 ? Math.round((allDoneCount / allTasksCount) * 100) : 0;

    const detailParts: string[] = [];
    if (scrumCount > 0) detailParts.push(`${scrumCount} Scrum`);
    if (scrumbanCount > 0) detailParts.push(`${scrumbanCount} Scrumban`);
    if (kanbanCount > 0) detailParts.push(`${kanbanCount} Kanban`);
    const activeProjectsDetail =
      detailParts.length > 0 ? detailParts.join(' · ') : 'Chưa có dự án';

    return {
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
      },
      stats: {
        activeProjects: {
          count: mappedProjects.length,
          scrumCount,
          kanbanCount,
          scrumbanCount,
          detail: activeProjectsDetail,
          methodLabel: `${allTasksCount} công việc`,
        },
        tasksToday: {
          count: openMyTasks.length,
          dueTodayCount,
          highPriorityCount,
          overdueCount,
        },
        sprintProgress: primaryActiveSprint
          ? {
              sprintName: primaryActiveSprint.name,
              percent:
                primaryActiveSprint.totalPoints > 0
                  ? Math.round(
                      (primaryActiveSprint.completedPoints / primaryActiveSprint.totalPoints) * 100,
                    )
                  : primaryActiveSprint.totalTasks > 0
                    ? Math.round(
                        (primaryActiveSprint.completedTasks / primaryActiveSprint.totalTasks) * 100,
                      )
                    : 0,
              currentPoints: primaryActiveSprint.completedPoints,
              totalPoints: primaryActiveSprint.totalPoints,
              completedTasks: primaryActiveSprint.completedTasks,
              totalTasks: primaryActiveSprint.totalTasks,
              daysLeft: primaryActiveSprint.daysLeft,
              hasActiveSprint: true,
              activeSprintCount: activeSprintCandidates.length,
            }
          : {
              sprintName: 'công việc chung',
              percent: overallTaskPercent,
              currentPoints: 0,
              totalPoints: 0,
              completedTasks: allDoneCount,
              totalTasks: allTasksCount,
              daysLeft: null,
              hasActiveSprint: false,
              activeSprintCount: 0,
            },
        workspaceMembers: {
          count: Math.max(1, teamMembers.length),
          avatars: teamMembers.slice(0, 4).map((m) => ({
            id: m.id,
            name: m.name,
            initials: m.initials,
            bg: m.bg,
          })),
        },
      },
      projects: mappedProjects,
      myTasks,
      velocity,
      teamMembers,
    };
  }
}
