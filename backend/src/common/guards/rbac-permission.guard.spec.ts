import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ExecutionContext, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { RbacPermissionGuard } from './rbac-permission.guard.js';
import { ProjectAccessResolver } from '../../modules/rbac/project-access-resolver.service.js';
import { Project } from '../../modules/projects/entities/project.entity.js';
import { ProjectMember } from '../../modules/projects/entities/project-member.entity.js';
import { Workspace } from '../../modules/workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../../modules/workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../../modules/workspaces/enums/workspace-role.enum.js';
import { Sprint } from '../../modules/sprints/entities/sprint.entity.js';
import { Task } from '../../modules/tasks/entities/task.entity.js';
import { User } from '../../modules/auth/entities/user.entity.js';

describe('RbacPermissionGuard - Unit Tests', () => {
  let guard: RbacPermissionGuard;
  let reflector: Reflector;
  let projectRepo: any;
  let workspaceRepo: any;
  let wsMemberRepo: any;
  let projMemberRepo: any;
  let sprintRepo: any;
  let taskRepo: any;
  let userRepo: any;

  const mockUserId = '11111111-1111-1111-1111-111111111111';
  const mockWsId = '22222222-2222-2222-2222-222222222222';
  const mockProjectId = '33333333-3333-3333-3333-333333333333';

  const createMockContext = (
    user: any,
    params: any = {},
    body: any = {},
    query: any = {},
    headers: any = {},
  ): ExecutionContext => {
    const req = {
      user,
      params,
      body,
      query,
      headers,
      // Giả lập đúng hành vi NestJS + Express globalPrefix: request.baseUrl luôn là ""
      baseUrl: '',
    };
    return {
      getHandler: vi.fn(),
      getClass: vi.fn(),
      switchToHttp: vi.fn().mockReturnValue({
        getRequest: vi.fn().mockReturnValue(req),
      }),
    } as unknown as ExecutionContext;
  };

  beforeEach(async () => {
    projectRepo = { findOne: vi.fn(), find: vi.fn().mockResolvedValue([]) };
    workspaceRepo = { findOne: vi.fn() };
    wsMemberRepo = { findOne: vi.fn(), find: vi.fn().mockResolvedValue([]) };
    projMemberRepo = { findOne: vi.fn(), find: vi.fn().mockResolvedValue([]) };
    sprintRepo = { findOne: vi.fn() };
    taskRepo = { findOne: vi.fn() };
    userRepo = { findOne: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RbacPermissionGuard,
        ProjectAccessResolver,
        {
          provide: Reflector,
          useValue: {
            getAllAndOverride: vi.fn(),
          },
        },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(ProjectMember), useValue: projMemberRepo },
        { provide: getRepositoryToken(Workspace), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: wsMemberRepo },
        { provide: getRepositoryToken(Sprint), useValue: sprintRepo },
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
      ],
    }).compile();

    guard = module.get<RbacPermissionGuard>(RbacPermissionGuard);
    reflector = module.get<Reflector>(Reflector);
  });

  it('cho phép đi qua khi route không gắn @RequirePermission()', async () => {
    vi.mocked(reflector.getAllAndOverride).mockReturnValue(undefined);
    const ctx = createMockContext({ id: mockUserId });

    const result = await guard.canActivate(ctx);
    expect(result).toBe(true);
  });

  it('ném ForbiddenException khi không có user đăng nhập', async () => {
    vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_VIEW_ONLY']);
    const ctx = createMockContext(null);

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  it('FAIL-CLOSED: ném ForbiddenException khi có @RequirePermission nhưng không xác định được phạm vi', async () => {
    vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_CONFIGURE']);
    const ctx = createMockContext({ id: mockUserId }, { id: mockProjectId });

    await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
  });

  describe('Ngữ cảnh Workspace', () => {
    it('cho phép Workspace OWNER hoặc user có quyền WORKSPACE_ADMIN đi qua', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['WORKSPACE_MEMBER_MANAGE']);
      const ctx = createMockContext({ id: mockUserId }, { wsId: mockWsId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.OWNER,
        roleEntity: null,
      });

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('cho phép thành viên có đủ quyền yêu cầu đi qua (ví dụ WORKSPACE_PROJECT_CREATE)', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['WORKSPACE_PROJECT_CREATE']);
      const ctx = createMockContext({ id: mockUserId }, {}, { workspaceId: mockWsId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [
            { permission: { code: 'WORKSPACE_PROJECT_VIEW' } },
            { permission: { code: 'WORKSPACE_PROJECT_CREATE' } },
          ],
        },
      });

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
    });

    it('ném ForbiddenException khi thành viên thường không có WORKSPACE_PROJECT_CREATE', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['WORKSPACE_PROJECT_CREATE']);
      const ctx = createMockContext({ id: mockUserId }, {}, { workspaceId: mockWsId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_PROJECT_VIEW' } }],
        },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Ngữ cảnh Project', () => {
    beforeEach(() => {
      projectRepo.findOne.mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        workspace_id: mockWsId,
      });
    });

    it('ném NotFoundException khi không tìm thấy dự án', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_VIEW_ONLY']);
      projectRepo.findOne.mockResolvedValue(null);
      projectRepo.find.mockResolvedValue([]);
      const ctx = createMockContext({ id: mockUserId }, { projectId: 'NONEXIST' });

      await expect(guard.canActivate(ctx)).rejects.toThrow(NotFoundException);
    });

    it('cho phép thành viên trực tiếp của Project (khách ngoài Workspace) đi qua nếu có đủ quyền Project', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_VIEW_ONLY']);
      const ctx = createMockContext({ id: mockUserId }, { projectId: mockProjectId });

      wsMemberRepo.findOne.mockResolvedValue(null);
      projMemberRepo.findOne.mockResolvedValue({
        project_id: mockProjectId,
        user_id: mockUserId,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'PROJECT_VIEW_ONLY' } }],
        },
      });

      await expect(guard.canActivate(ctx)).resolves.toBe(true);
      expect(projMemberRepo.findOne).toHaveBeenCalled();
    });

    it('chặn khi user không thuộc cả Workspace lẫn Project', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_VIEW_ONLY']);
      const ctx = createMockContext({ id: mockUserId }, { projectId: mockProjectId });

      wsMemberRepo.findOne.mockResolvedValue(null);
      projMemberRepo.findOne.mockResolvedValue(null);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('Workspace ADMIN có quyền vượt cấp (toàn quyền) trên mọi dự án thuộc Workspace', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_MANAGE']);
      const ctx = createMockContext({ id: mockUserId }, { projectId: mockProjectId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.ADMIN,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_ADMIN' } }],
        },
      });

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      expect(projMemberRepo.findOne).not.toHaveBeenCalled();
    });

    it('cho phép Project Member có đúng quyền được đi qua và chuẩn hóa projectId về UUID', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['TASK_WRITE']);
      projectRepo.find.mockResolvedValue([
        { id: mockProjectId, key: 'PROJ', workspace_id: mockWsId },
      ]);
      const ctx = createMockContext({ id: mockUserId }, { projectId: 'PROJ' });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_PROJECT_VIEW' } }],
        },
      });

      projMemberRepo.findOne.mockResolvedValue({
        project_id: mockProjectId,
        user_id: mockUserId,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'TASK_WRITE' } }],
        },
      });

      const result = await guard.canActivate(ctx);
      expect(result).toBe(true);
      const req = ctx.switchToHttp().getRequest();
      expect(req.params.projectId).toBe(mockProjectId);
      expect(req.resolvedProject?.id).toBe(mockProjectId);
    });

    it('ném ForbiddenException khi Project Member thiếu quyền (ví dụ VIEWER gọi PROJECT_CONFIGURE)', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_CONFIGURE']);
      const ctx = createMockContext({ id: mockUserId }, { projectId: mockProjectId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_PROJECT_VIEW' } }],
        },
      });

      projMemberRepo.findOne.mockResolvedValue({
        project_id: mockProjectId,
        user_id: mockUserId,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'PROJECT_VIEW_ONLY' } }],
        },
      });

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('ném ForbiddenException khi Workspace MEMBER không thuộc dự án kín (project_members = null)', async () => {
      vi.mocked(reflector.getAllAndOverride).mockReturnValue(['PROJECT_VIEW_ONLY']);
      const ctx = createMockContext({ id: mockUserId }, { projectId: mockProjectId });

      wsMemberRepo.findOne.mockResolvedValue({
        workspace_id: mockWsId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_PROJECT_VIEW' } }],
        },
      });

      projMemberRepo.findOne.mockResolvedValue(null);

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });
  });
});
