import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import {
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ProjectsService } from './projects.service.js';
import { Project, ProjectMethodology } from './entities/project.entity.js';
import { Status, StatusCategory } from './entities/status.entity.js';
import { WorkType } from './entities/work-type.entity.js';
import { ProjectMember, ProjectRole } from './entities/project-member.entity.js';
import { Workflow } from './entities/workflow.entity.js';
import { WorkflowTransition } from './entities/workflow-transition.entity.js';
import { CustomField, CustomFieldType } from './entities/custom-field.entity.js';
import { Label } from './entities/label.entity.js';
import { StarredProject } from './entities/starred-project.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { Workspace } from '../workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../workspaces/enums/workspace-role.enum.js';
import { User } from '../auth/entities/user.entity.js';
import { Role, RoleScope } from '../rbac/entities/role.entity.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { BadRequestException } from '@nestjs/common';

describe('ProjectsService - Unit Tests', () => {
  let service: ProjectsService;
  let projectRepo: Partial<Repository<Project>>;
  let statusRepo: Partial<Repository<Status>>;
  let workTypeRepo: Partial<Repository<WorkType>>;
  let projectMemberRepo: Partial<Repository<ProjectMember>>;
  let workspaceRepo: Partial<Repository<Workspace>>;
  let memberRepo: Partial<Repository<WorkspaceMember>>;
  let userRepo: Partial<Repository<User>>;
  let roleRepo: Partial<Repository<Role>>;
  let workflowRepo: Partial<Repository<Workflow>>;
  let workflowTransitionRepo: Partial<Repository<WorkflowTransition>>;
  let customFieldRepo: Partial<Repository<CustomField>>;
  let labelRepo: Partial<Repository<Label>>;
  let starredProjectRepo: Partial<Repository<StarredProject>>;
  let taskRepo: Partial<Repository<Task>>;
  let mockQueryRunner: any;

  const mockUserId = 'user-uuid-111';
  const mockWorkspaceId = 'ws-uuid-222';

  beforeEach(async () => {
    projectRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      create: vi.fn((data: any) => ({
        ...data,
        id: 'proj-uuid-333',
        created_at: new Date('2026-01-01'),
        updated_at: new Date('2026-01-01'),
      }) as Project),
      save: vi.fn(async (entity: any) => ({
        ...entity,
        id: entity.id || 'proj-uuid-333',
        created_at: entity.created_at || new Date('2026-01-01'),
        updated_at: entity.updated_at || new Date('2026-01-01'),
      })),
      remove: vi.fn(),
      softRemove: vi.fn(),
    };

    statusRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
      count: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'status-mock-id' } as Status)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'status-mock-id' })),
      remove: vi.fn(),
    };

    workTypeRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
      count: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'wt-mock-id' } as WorkType)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'wt-mock-id' })),
      remove: vi.fn(),
    };

    projectMemberRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'pm-id' })),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'pm-id' })),
      remove: vi.fn(),
    };

    workspaceRepo = {
      findOne: vi.fn(),
    };

    memberRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'wm-mock-id' })),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'wm-mock-id' })),
    };

    userRepo = {
      findOne: vi.fn(),
    };

    roleRepo = {
      findOne: vi.fn(),
    };

    workflowRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'wf-mock-id' } as Workflow)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'wf-mock-id' })),
      remove: vi.fn(),
    };

    workflowTransitionRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'wft-mock-id' } as WorkflowTransition)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'wft-mock-id' })),
      remove: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    customFieldRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn((data: any) => ({ ...data, id: 'cf-mock-id' } as CustomField)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'cf-mock-id' })),
      remove: vi.fn(),
    };

    labelRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'label-mock-id' } as Label)),
      save: vi.fn(async (data: any) => ({ ...data, id: data.id || 'label-mock-id' })),
      remove: vi.fn(),
    };

    labelRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ id: 'label-uuid-1', ...data })),
      save: vi.fn(async (data: any) => data),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    starredProjectRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ id: 'star-uuid-1', createdAt: new Date('2026-01-01'), ...data })),
      save: vi.fn(async (data: any) => data),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    taskRepo = {
      count: vi.fn().mockResolvedValue(0),
      update: vi.fn().mockResolvedValue(undefined),
    };

    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      release: vi.fn().mockResolvedValue(undefined),
      manager: {
        create: vi.fn((entityClass: any, data: any) => ({
          ...data,
          id: data.id || 'mock-generated-id',
          created_at: new Date('2026-01-01'),
          updated_at: new Date('2026-01-01'),
        })),
        save: vi.fn(async (_entityClass: any, data: any) => {
          if (Array.isArray(data)) return data;
          return {
            ...data,
            id: data.id || 'proj-uuid-333',
            created_at: data.created_at || new Date('2026-01-01'),
            updated_at: data.updated_at || new Date('2026-01-01'),
          };
        }),
        findOne: vi.fn().mockResolvedValue({ id: 'role-owner-id' }),
        update: vi.fn().mockResolvedValue(undefined),
        delete: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
      },
    };

    const mockDataSource = {
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(Status), useValue: statusRepo },
        { provide: getRepositoryToken(WorkType), useValue: workTypeRepo },
        { provide: getRepositoryToken(ProjectMember), useValue: projectMemberRepo },
        { provide: getRepositoryToken(Workflow), useValue: workflowRepo },
        { provide: getRepositoryToken(WorkflowTransition), useValue: workflowTransitionRepo },
        { provide: getRepositoryToken(CustomField), useValue: customFieldRepo },
        { provide: getRepositoryToken(Label), useValue: labelRepo },
        { provide: getRepositoryToken(StarredProject), useValue: starredProjectRepo },
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(Workspace), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: memberRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Role), useValue: roleRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ProjectsService>(ProjectsService);
  });

  // =========================================================
  // 1. HAPPY PATH
  // =========================================================
  describe('create - Happy Path', () => {
    it('tạo dự án thành công và chuẩn hóa chữ hoa cho key', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.OWNER,
      });
      projectRepo.findOne = vi.fn().mockResolvedValue(null); // Key chưa tồn tại

      const dto: CreateProjectDto = {
        name: '  Hệ Thống Bán Hàng  ',
        key: 'ecom',
        workspaceId: mockWorkspaceId,
        color: 'bg-emerald-600',
        description: '  Mô tả dự án  ',
      };

      const result = await service.create(mockUserId, dto);

      expect(workspaceRepo.findOne).toHaveBeenCalledWith({ where: { id: mockWorkspaceId } });
      expect(memberRepo.findOne).toHaveBeenCalledWith({
        where: { workspace_id: mockWorkspaceId, user_id: mockUserId },
        relations: {
          roleEntity: {
            rolePermissions: {
              permission: true,
            },
          },
        },
      });
      expect(mockQueryRunner.manager.create).toHaveBeenCalledWith(
        Project,
        expect.objectContaining({
          name: 'Hệ Thống Bán Hàng',
          key: 'ECOM',
          color: 'bg-emerald-600',
          description: 'Mô tả dự án',
          workspace_id: mockWorkspaceId,
          owner_id: mockUserId,
        }),
      );
      expect(result.key).toBe('ECOM');
      expect(result.name).toBe('Hệ Thống Bán Hàng');
      expect(result.workspaceId).toBe(mockWorkspaceId);
    });

    it('gán màu mặc định khi không truyền trường color', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.ADMIN,
      });
      projectRepo.findOne = vi.fn().mockResolvedValue(null);

      const dto: CreateProjectDto = {
        name: 'Dự án Mặc định',
        key: 'DEF',
        workspaceId: mockWorkspaceId,
      };

      const result = await service.create(mockUserId, dto);
      expect(result.color).toBe('bg-indigo-600');
    });

    it('thêm các thành viên được chọn trong dto.members vào ProjectMember khi tạo dự án', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.OWNER,
      });
      projectRepo.findOne = vi.fn().mockResolvedValue(null);

      const savedExtraMembers: any[] = [];
      mockQueryRunner.manager.find = vi.fn().mockImplementation(async (entity: any) => {
        if (entity === WorkspaceMember || entity?.name === 'WorkspaceMember') {
          return [{ workspace_id: mockWorkspaceId, user_id: 'user-2' }];
        }
        if (entity === Role || entity?.name === 'Role') {
          return [
            { id: 'role-owner', name: 'OWNER', scope: 'PROJECT' },
            { id: 'role-member', name: 'MEMBER', scope: 'PROJECT' },
          ];
        }
        return [];
      });
      mockQueryRunner.manager.save = vi.fn().mockImplementation(async (entity: any, payload: any) => {
        if (Array.isArray(payload) && (entity === ProjectMember || entity?.name === 'ProjectMember')) {
          savedExtraMembers.push(...payload);
        }
        if (Array.isArray(payload)) return payload;
        return { ...payload, id: payload?.id || 'saved-id' };
      });

      await service.create(mockUserId, {
        name: 'Team Project',
        key: 'TEAM',
        workspaceId: mockWorkspaceId,
        members: [{ userId: 'user-2', roleId: 'role-member' }],
      });

      expect(savedExtraMembers).toHaveLength(1);
      expect(savedExtraMembers[0]).toMatchObject({
        user_id: 'user-2',
        roleId: 'role-member',
      });
    });
  });

  // =========================================================
  // 2. EXTREME / EDGE / PERMISSION CASES
  // =========================================================
  describe('create - Tình huống cực đoan & Bảo mật', () => {
    it('ném NotFoundException khi không tìm thấy Workspace', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue(null);

      await expect(
        service.create(mockUserId, {
          name: 'Project Test',
          key: 'TEST',
          workspaceId: 'non-existent-ws',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('ném ForbiddenException khi user không phải là thành viên của Workspace', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue(null); // User lạ

      await expect(
        service.create('stranger-user-id', {
          name: 'Project Test',
          key: 'TEST',
          workspaceId: mockWorkspaceId,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('ném ForbiddenException khi thành viên thường (MEMBER/VIEWER) không có quyền WORKSPACE_PROJECT_CREATE', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: {
          rolePermissions: [{ permission: { code: 'WORKSPACE_PROJECT_VIEW' } }],
        },
      });

      await expect(
        service.create(mockUserId, {
          name: 'Project Test',
          key: 'TEST',
          workspaceId: mockWorkspaceId,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('ném ConflictException khi mã dự án (Key) đã tồn tại trong cùng Workspace', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.ADMIN,
      });
      // Đã có dự án mang key 'TASKO' trong workspace này
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'existing-proj-id',
        key: 'TASKO',
        workspace_id: mockWorkspaceId,
      });

      await expect(
        service.create(mockUserId, {
          name: 'Tasko Web',
          key: 'tasko', // Viết thường nhưng phải bị chặn vì trùng 'TASKO'
          workspaceId: mockWorkspaceId,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // =========================================================
  // 3. READ QUERIES (findAllByWorkspace, findById)
  // =========================================================
  describe('findAllByWorkspace & findById', () => {
    it('lấy danh sách dự án theo cơ chế Private (MEMBER chỉ thấy dự án tham gia, ADMIN thấy tất cả)', async () => {
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
      });
      projectRepo.find = vi.fn().mockResolvedValue([
        { id: 'p1', name: 'P1', key: 'P1', workspace_id: mockWorkspaceId, owner_id: mockUserId },
        { id: 'p2', name: 'P2', key: 'P2', workspace_id: mockWorkspaceId, owner_id: 'other-owner' },
      ]);
      projectMemberRepo.find = vi.fn().mockResolvedValue([{ project_id: 'p1', user_id: mockUserId }]);

      const memberList = await service.findAllByWorkspace(mockUserId, mockWorkspaceId);
      expect(memberList.length).toBe(1);
      expect(memberList[0].key).toBe('P1');

      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.OWNER,
      });
      const ownerList = await service.findAllByWorkspace(mockUserId, mockWorkspaceId);
      expect(ownerList.length).toBe(2);
    });

    it('chặn truy cập danh sách dự án nếu không thuộc workspace', async () => {
      memberRepo.findOne = vi.fn().mockResolvedValue(null);

      await expect(service.findAllByWorkspace(mockUserId, 'private-ws')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('trả về rỗng [] khi lấy tất cả dự án nhưng user chưa tham gia workspace nào', async () => {
      memberRepo.find = vi.fn().mockResolvedValue([]); // Không có workspace nào

      const list = await service.findAllByWorkspace(mockUserId);
      expect(list).toEqual([]);
    });

    it('lấy chi tiết dự án theo ID thành công khi user thuộc project_members', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'proj-1',
        name: 'Project One',
        key: 'P1',
        workspace_id: mockWorkspaceId,
        owner_id: mockUserId,
      });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
      });
      projectMemberRepo.findOne = vi.fn().mockResolvedValue({
        project_id: 'proj-1',
        user_id: mockUserId,
        role: ProjectRole.OWNER,
      });

      const result = await service.findById(mockUserId, 'proj-1');
      expect(result.id).toBe('proj-1');
      expect(result.name).toBe('Project One');
    });

    it('ném NotFoundException khi không tìm thấy ID dự án', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue(null);

      await expect(service.findById(mockUserId, 'non-existent-proj')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('ném ForbiddenException khi xem chi tiết dự án thuộc workspace mà user không có quyền', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'proj-secret',
        workspace_id: 'secret-ws-id',
      });
      memberRepo.findOne = vi.fn().mockResolvedValue(null);

      await expect(service.findById(mockUserId, 'proj-secret')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('delete', () => {
    it('ném lỗi NotFoundException nếu dự án không tồn tại', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue(null);
      await expect(service.delete(mockUserId, 'non-existent')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('ném lỗi ForbiddenException nếu user không thuộc workspace', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        owner_id: mockUserId,
      } as Project);
      vi.mocked(memberRepo.findOne!).mockResolvedValue(null);

      await expect(service.delete(mockUserId, 'proj-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('xóa dự án thành công khi user là chủ sở hữu dự án', async () => {
      const mockProj = {
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        owner_id: mockUserId,
      } as Project;
      vi.mocked(projectRepo.findOne!).mockResolvedValue(mockProj);
      vi.mocked(memberRepo.findOne!).mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
      } as WorkspaceMember);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue({
        project_id: 'proj-1',
        user_id: mockUserId,
        role: ProjectRole.OWNER,
      } as ProjectMember);

      await service.delete(mockUserId, 'proj-1');
      expect(projectRepo.softRemove).toHaveBeenCalledWith(mockProj);
    });
  });

  describe('Quản lý thành viên Dự án & Chuyển quyền sở hữu', () => {
    const projId = 'proj-uuid-111';
    const targetUserId = 'target-user-222';
    const roleId = 'role-member-333';

    it('getProjectMembers: lấy danh sách thành viên dự án thành công', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, workspace_id: mockWorkspaceId } as Project);
      vi.mocked(projectMemberRepo.find!).mockResolvedValue([
        {
          id: 'pm-1',
          user_id: mockUserId,
          user: { id: mockUserId, email: 'owner@example.com', full_name: 'Owner', avatar_url: null },
          roleId: 'role-owner',
          roleEntity: { id: 'role-owner', name: 'OWNER' },
          role: ProjectRole.OWNER,
          joined_at: new Date(),
        } as any,
      ]);

      const res = await service.getProjectMembers(projId);
      expect(res).toHaveLength(1);
      expect(res[0].role.name).toBe('OWNER');
    });

    it('addProjectMember: thêm thành viên vào dự án thành công khi đã thuộc Workspace', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, workspace_id: mockWorkspaceId } as Project);
      vi.mocked(roleRepo.findOne!).mockResolvedValue({ id: roleId, name: 'MEMBER', scope: RoleScope.PROJECT } as Role);
      vi.mocked(userRepo.findOne!).mockResolvedValue({ id: targetUserId, email: 'member@example.com' } as User);
      vi.mocked(memberRepo.findOne!).mockResolvedValue({ id: 'ws-mem-1' } as any); // Đã thuộc workspace
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue(null); // Chưa thuộc project

      const res = await service.addProjectMember(projId, { userId: targetUserId, roleId });
      expect(res.userId).toBe(targetUserId);
      expect(projectMemberRepo.save).toHaveBeenCalled();
    });

    it('addProjectMember: chặn thêm người dùng chưa thuộc Workspace (chống leo thang quyền)', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, workspace_id: mockWorkspaceId } as Project);
      vi.mocked(roleRepo.findOne!).mockResolvedValue({ id: roleId, name: 'MEMBER', scope: RoleScope.PROJECT } as Role);
      vi.mocked(userRepo.findOne!).mockResolvedValue({ id: targetUserId, email: 'outsider@example.com' } as User);
      vi.mocked(memberRepo.findOne!).mockResolvedValue(null); // Chưa thuộc workspace!

      await expect(
        service.addProjectMember(projId, { userId: targetUserId, roleId }),
      ).rejects.toThrow(BadRequestException);
      expect(memberRepo.save).not.toHaveBeenCalled();
      expect(projectMemberRepo.save).not.toHaveBeenCalled();
    });

    it('updateProjectMemberRole: chặn đổi sang role OWNER qua API này', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, owner_id: mockUserId } as Project);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue({
        id: 'pm-1',
        project_id: projId,
        user_id: targetUserId,
        role: ProjectRole.MEMBER,
      } as any);
      vi.mocked(roleRepo.findOne!).mockResolvedValue({ id: 'owner-role-id', name: 'OWNER', scope: RoleScope.PROJECT } as Role);

      await expect(
        service.updateProjectMemberRole(projId, targetUserId, { roleId: 'owner-role-id' }),
      ).rejects.toThrow('Không thể gán vai trò Chủ sở hữu qua API này');
    });

    it('removeProjectMember: chặn xóa OWNER khỏi dự án', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, owner_id: mockUserId } as Project);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue({
        id: 'pm-owner',
        project_id: projId,
        user_id: mockUserId,
        role: ProjectRole.OWNER,
      } as any);

      await expect(service.removeProjectMember(projId, mockUserId)).rejects.toThrow(
        'Không thể xóa Chủ sở hữu khỏi dự án. Vui lòng chuyển quyền sở hữu trước!',
      );
    });

    it('transferOwnership: chuyển quyền sở hữu thành công trong Transaction', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, owner_id: mockUserId } as Project);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue({
        id: 'pm-target',
        project_id: projId,
        user_id: targetUserId,
      } as any);

      const res = await service.transferOwnership(mockUserId, projId, { targetUserId });
      expect(mockQueryRunner.startTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.manager.update).toHaveBeenCalledTimes(3);
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(res.success).toBe(true);
    });

    it('transferOwnership: ném BadRequestException nếu targetUserId chưa là thành viên dự án', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({ id: projId, owner_id: mockUserId } as Project);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.transferOwnership(mockUserId, projId, { targetUserId }),
      ).rejects.toThrow('Người nhận chuyển giao quyền sở hữu phải là thành viên của dự án!');
    });
  });

  // =========================================================
  // 4. DTO VALIDATION TESTS
  // =========================================================
  describe('CreateProjectDto - Validation Tests', () => {
    it('chấp nhận DTO chuẩn hợp lệ', async () => {
      const dto = plainToInstance(CreateProjectDto, {
        name: 'Tasko Agile System',
        key: 'TASKO',
        workspaceId: '123e4567-e89b-12d3-a456-426614174000',
        color: 'bg-indigo-600',
        description: 'Quản lý dự án Scrum & Kanban',
      });

      const errors = await validate(dto);
      expect(errors.length).toBe(0);
    });

    it('chặn tên để trống hoặc vượt quá 100 ký tự', async () => {
      const dto = plainToInstance(CreateProjectDto, {
        name: 'a'.repeat(101),
        key: 'KEY',
        workspaceId: '123e4567-e89b-12d3-a456-426614174000',
      });

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('chặn Key có độ dài < 2 hoặc > 10 ký tự', async () => {
      const shortDto = plainToInstance(CreateProjectDto, {
        name: 'Name',
        key: 'K',
        workspaceId: '123e4567-e89b-12d3-a456-426614174000',
      });
      const longDto = plainToInstance(CreateProjectDto, {
        name: 'Name',
        key: 'VERYLONGKEY123',
        workspaceId: '123e4567-e89b-12d3-a456-426614174000',
      });

      expect((await validate(shortDto)).some((e) => e.property === 'key')).toBe(true);
      expect((await validate(longDto)).some((e) => e.property === 'key')).toBe(true);
    });

    it('chặn Key chứa khoảng trắng, ký tự đặc biệt hoặc dấu tiếng Việt', async () => {
      const payloads = ['PRO J', 'PR-1', 'PRO@', 'DỰÁN', 'PR#OJ'];
      for (const invalidKey of payloads) {
        const dto = plainToInstance(CreateProjectDto, {
          name: 'Valid Name',
          key: invalidKey,
          workspaceId: '123e4567-e89b-12d3-a456-426614174000',
        });
        const errors = await validate(dto);
        expect(errors.some((e) => e.property === 'key')).toBe(true);
      }
    });

    it('chặn workspaceId không phải định dạng UUID', async () => {
      const dto = plainToInstance(CreateProjectDto, {
        name: 'Valid Name',
        key: 'VALID',
        workspaceId: 'invalid-not-uuid',
      });

      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'workspaceId')).toBe(true);
    });
  });

  // =========================================================
  // 12. DYNAMIC WORKFLOW & CONFIG TESTS
  // =========================================================
  describe('WorkType Management', () => {
    it('tạo WorkType thành công', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.save = vi.fn().mockResolvedValue({ id: 'wt-1', name: 'Hotfix' } as WorkType);

      const result = await service.createWorkType('proj-1', { name: 'Hotfix' });
      expect(result.name).toBe('Hotfix');
    });

    it('xóa WorkType ném BadRequestException nếu đang có task mà thiếu fallbackId', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.findOne = vi.fn().mockResolvedValue({ id: 'wt-1' });
      taskRepo.count = vi.fn().mockResolvedValue(5);

      await expect(service.deleteWorkType('proj-1', 'wt-1')).rejects.toThrow(BadRequestException);
    });

    it('xóa WorkType thành công khi có fallbackId hợp lệ', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.findOne = vi.fn().mockImplementation(async ({ where }: any) => {
        if (where.id === 'wt-1') return { id: 'wt-1' } as WorkType;
        if (where.id === 'wt-fallback') return { id: 'wt-fallback' } as WorkType;
        return null;
      });
      taskRepo.count = vi.fn().mockResolvedValue(5);

      const result = await service.deleteWorkType('proj-1', 'wt-1', { fallbackWorkTypeId: 'wt-fallback' });
      expect(result.success).toBe(true);
    });
  });

  describe('Status Management & WIP Limit', () => {
    it('tạo Status ném BadRequestException nếu wipLimit < 1', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      await expect(
        service.createStatus('proj-1', {
          name: 'Review',
          category: StatusCategory.IN_PROGRESS,
          wipLimit: 0,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('xóa Status ném BadRequestException nếu có Task mà không có fallbackStatusId', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      statusRepo.findOne = vi.fn().mockResolvedValue({ id: 'st-1' });
      taskRepo.count = vi.fn().mockResolvedValue(2);

      await expect(service.deleteStatus('proj-1', 'st-1')).rejects.toThrow(BadRequestException);
    });

    it('xóa Status thành công và chuyển Task sang fallbackStatusId', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      statusRepo.findOne = vi.fn().mockImplementation(async ({ where }: any) => {
        if (where.id === 'st-1') return { id: 'st-1' } as Status;
        if (where.id === 'st-fallback') return { id: 'st-fallback' } as Status;
        return null;
      });
      taskRepo.count = vi.fn().mockResolvedValue(2);

      const result = await service.deleteStatus('proj-1', 'st-1', { fallbackStatusId: 'st-fallback' });
      expect(result.success).toBe(true);
    });
  });

  describe('Workflow & Transitions', () => {
    it('cập nhật transitions ném BadRequestException nếu fromStatus === toStatus', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workflowRepo.findOne = vi.fn().mockResolvedValue({ id: 'wf-1' });
      statusRepo.find = vi.fn().mockResolvedValue([{ id: 'st-1' }]);

      await expect(
        service.updateWorkflowTransitions('proj-1', 'wf-1', {
          transitions: [{ fromStatusId: 'st-1', toStatusId: 'st-1' }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('cập nhật transitions thành công khi dữ liệu hợp lệ', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workflowRepo.findOne = vi.fn().mockResolvedValue({ id: 'wf-1' });
      statusRepo.find = vi.fn().mockResolvedValue([{ id: 'st-1' }, { id: 'st-2' }]);
      workflowTransitionRepo.find = vi.fn().mockResolvedValue([
        { id: 'wft-1', fromStatusId: 'st-1', toStatusId: 'st-2' },
      ]);

      const result = await service.updateWorkflowTransitions('proj-1', 'wf-1', {
        transitions: [{ fromStatusId: 'st-1', toStatusId: 'st-2' }],
      });
      expect(result.length).toBe(1);
    });
  });

  describe('CustomField Management', () => {
    it('tạo CustomField SELECT ném BadRequestException nếu thiếu options', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });

      await expect(
        service.createCustomField('proj-1', {
          name: 'Priority Level',
          fieldType: CustomFieldType.SELECT,
          options: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('tạo CustomField thành công khi hợp lệ', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      customFieldRepo.save = vi.fn().mockResolvedValue({
        id: 'cf-1',
        name: 'Sprint Goal',
        fieldType: CustomFieldType.TEXT,
      } as CustomField);

      const result = await service.createCustomField('proj-1', {
        name: 'Sprint Goal',
        fieldType: CustomFieldType.TEXT,
      });
      expect(result.name).toBe('Sprint Goal');
    });
  });

  describe('Update Settings & Methodology', () => {
    it('chuyển đổi methodology và cập nhật settings thành công', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        settings: {},
      });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        user_id: mockUserId,
        workspace_id: mockWorkspaceId,
        role: WorkspaceRole.ADMIN,
      });
      projectRepo.save = vi.fn().mockImplementation(async (p) => p);

      const result = await service.updateSettings(mockUserId, 'proj-1', {
        methodology: ProjectMethodology.SCRUM,
        settings: { views: ['control', 'board', 'backlog'] },
      });

      expect(result.methodology).toBe(ProjectMethodology.SCRUM);
      expect(result.settings?.views).toContain('backlog');
    });
  });

  describe('Labels CRUD', () => {
    it('tạo nhãn mới thành công khi tên chưa tồn tại', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      labelRepo.findOne = vi.fn().mockResolvedValue(null);
      labelRepo.save = vi.fn().mockResolvedValue({
        id: 'label-1',
        projectId: 'proj-1',
        name: 'Frontend',
        color: '#4f46e5',
      } as Label);

      const result = await service.createLabel('proj-1', {
        name: '  Frontend  ',
        color: '#4f46e5',
      });

      expect(result.name).toBe('Frontend');
      expect(result.color).toBe('#4f46e5');
    });

    it('ném ConflictException khi tạo nhãn trùng tên trong dự án', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      labelRepo.find = vi.fn().mockResolvedValue([{ id: 'label-1', name: 'Frontend' } as Label]);

      await expect(
        service.createLabel('proj-1', { name: 'frontend', color: '#4f46e5' }),
      ).rejects.toThrow(ConflictException);
    });

    it('xóa nhãn thành công và ném NotFoundException khi không tồn tại', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      labelRepo.findOne = vi.fn().mockResolvedValue({ id: 'label-1', projectId: 'proj-1' } as Label);

      const res = await service.deleteLabel('proj-1', 'label-1');
      expect(res.success).toBe(true);
      expect(labelRepo.remove).toHaveBeenCalled();

      labelRepo.findOne = vi.fn().mockResolvedValue(null);
      await expect(service.deleteLabel('proj-1', 'missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('WorkType Module protection', () => {
    it('chặn xóa loại công việc có isModule = true', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.findOne = vi.fn().mockResolvedValue({
        id: 'wt-mod',
        project_id: 'proj-1',
        name: 'Module',
        isModule: true,
      } as WorkType);

      await expect(service.deleteWorkType('proj-1', 'wt-mod')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('updateWorkType cho phép đổi màu/icon của Module nhưng chặn đổi thành Subtask hoặc đổi tên Module', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.findOne = vi.fn().mockResolvedValue({
        id: 'wt-mod',
        project_id: 'proj-1',
        name: 'Module',
        icon: 'Package',
        color: 'bg-purple-100',
        isModule: true,
      } as WorkType);

      const updated = await service.updateWorkType('proj-1', 'wt-mod', {
        icon: 'Layers',
        color: 'bg-indigo-100',
      });
      expect(updated.icon).toBe('Layers');
      expect(updated.color).toBe('bg-indigo-100');

      await expect(
        service.updateWorkType('proj-1', 'wt-mod', { isSubtask: true }),
      ).rejects.toThrow('Không thể chuyển loại công việc Module thành loại công việc con');

      await expect(
        service.updateWorkType('proj-1', 'wt-mod', { name: 'Custom Name' }),
      ).rejects.toThrow('Không thể đổi tên loại công việc Module');
    });

    it('deleteWorkType chặn chọn Module làm fallbackWorkTypeId và chặn xóa loại tiêu chuẩn cuối cùng', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      workTypeRepo.findOne = vi.fn().mockImplementation(async ({ where }: any) => {
        if (where.id === 'wt-task') return { id: 'wt-task', project_id: 'proj-1', isModule: false } as WorkType;
        if (where.id === 'wt-mod') return { id: 'wt-mod', project_id: 'proj-1', isModule: true } as WorkType;
        return null;
      });
      workTypeRepo.find = vi.fn().mockResolvedValue([
        { id: 'wt-mod', isModule: true },
        { id: 'wt-task', isModule: false },
        { id: 'wt-bug', isModule: false },
      ] as WorkType[]);
      taskRepo.count = vi.fn().mockResolvedValue(2);

      await expect(
        service.deleteWorkType('proj-1', 'wt-task', { fallbackWorkTypeId: 'wt-mod' }),
      ).rejects.toThrow('Không thể chọn loại công việc Module làm loại thay thế');

      // Chặn xóa loại tiêu chuẩn cuối cùng
      workTypeRepo.find = vi.fn().mockResolvedValue([
        { id: 'wt-mod', isModule: true },
        { id: 'wt-task', isModule: false },
      ] as WorkType[]);
      await expect(service.deleteWorkType('proj-1', 'wt-task')).rejects.toThrow(
        'Không thể xóa loại công việc tiêu chuẩn cuối cùng của dự án!',
      );
    });

    it('deleteStatus chặn xóa cột cuối cùng, tự chuyển task đã xóa mềm và gán lại is_default', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({ id: 'proj-1' });
      statusRepo.findOne = vi.fn().mockResolvedValue({
        id: 'st-only',
        project_id: 'proj-1',
        is_default: true,
      } as Status);
      statusRepo.find = vi.fn().mockResolvedValue([{ id: 'st-only', is_default: true } as Status]);

      await expect(service.deleteStatus('proj-1', 'st-only')).rejects.toThrow(
        'Không thể xóa cột trạng thái cuối cùng của dự án!',
      );

      // Có 0 task active nhưng 1 task đã xóa mềm -> tự migrate sang cột còn lại & gán lại is_default
      statusRepo.find = vi.fn().mockResolvedValue([
        { id: 'st-only', is_default: true, position: 1000 },
        { id: 'st-next', is_default: false, position: 2000 },
      ] as Status[]);
      taskRepo.count = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);

      const res = await service.deleteStatus('proj-1', 'st-only');
      expect(res.success).toBe(true);
      expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
        Task,
        { project_id: 'proj-1', status_id: 'st-only' },
        { status_id: 'st-next' },
      );
      expect(mockQueryRunner.manager.update).toHaveBeenCalledWith(
        Status,
        { id: 'st-next', project_id: 'proj-1' },
        { is_default: true },
      );
    });
  });

  describe('Starred Projects', () => {
    it('đánh dấu sao rồi bỏ đánh dấu sao dự án thành công', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
      });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
      });
      projectMemberRepo.findOne = vi.fn().mockResolvedValue({
        project_id: 'proj-1',
        user_id: mockUserId,
        role: ProjectRole.MEMBER,
      });

      starredProjectRepo.findOne = vi.fn().mockResolvedValue(null);
      const added = await service.toggleStarProject(mockUserId, 'proj-1');
      expect(added).toEqual({ projectId: 'proj-1', starred: true });
      expect(starredProjectRepo.save).toHaveBeenCalled();

      starredProjectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'star-1',
        userId: mockUserId,
        projectId: 'proj-1',
      } as StarredProject);
      const removed = await service.toggleStarProject(mockUserId, 'proj-1');
      expect(removed).toEqual({ projectId: 'proj-1', starred: false });
      expect(starredProjectRepo.remove).toHaveBeenCalled();
    });

    it('chặn người dùng ngoài workspace đánh dấu sao dự án', async () => {
      projectRepo.findOne = vi.fn().mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
      });
      memberRepo.findOne = vi.fn().mockResolvedValue(null);

      await expect(service.toggleStarProject(mockUserId, 'proj-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('lấy danh sách dự án đã đánh dấu sao và lọc dự án đã xóa mềm hoặc ngoài workspace hoặc dự án kín chưa tham gia', async () => {
      memberRepo.find = vi.fn().mockResolvedValue([
        { workspace_id: mockWorkspaceId, role: WorkspaceRole.MEMBER },
      ]);
      projectMemberRepo.find = vi.fn().mockResolvedValue([
        { project_id: 'proj-1', user_id: mockUserId },
      ]);
      starredProjectRepo.find = vi.fn().mockResolvedValue([
        {
          id: 'star-1',
          createdAt: new Date('2026-01-01'),
          project: {
            id: 'proj-1',
            key: 'TASKO',
            name: 'Tasko Core',
            color: 'bg-indigo-600',
            workspace_id: mockWorkspaceId,
            deleted_at: null,
            workspace: { id: mockWorkspaceId, slug: 'my-ws', name: 'My WS' },
          },
        },
        {
          id: 'star-deleted',
          createdAt: new Date('2026-01-01'),
          project: {
            id: 'proj-2',
            key: 'DEL',
            name: 'Deleted',
            color: 'bg-rose-600',
            workspace_id: mockWorkspaceId,
            deleted_at: new Date('2026-01-02'),
            workspace: { id: mockWorkspaceId, slug: 'my-ws', name: 'My WS' },
          },
        },
        {
          id: 'star-foreign',
          createdAt: new Date('2026-01-01'),
          project: {
            id: 'proj-3',
            key: 'FOR',
            name: 'Foreign',
            color: 'bg-emerald-600',
            workspace_id: 'other-ws',
            deleted_at: null,
            workspace: { id: 'other-ws', slug: 'other', name: 'Other' },
          },
        },
      ]);

      const result = await service.getStarredProjects(mockUserId);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'proj-1',
        key: 'TASKO',
        name: 'Tasko Core',
        workspaceSlug: 'my-ws',
        workspaceName: 'My WS',
      });
    });

    it('tạo đủ WorkflowTransition 2 chiều cho toàn bộ 4 cột khi khởi tạo dự án', async () => {
      workspaceRepo.findOne = vi.fn().mockResolvedValue({ id: mockWorkspaceId });
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.OWNER,
      });
      projectRepo.findOne = vi.fn().mockResolvedValue(null);

      let statusCounter = 0;
      mockQueryRunner.manager.create = vi.fn((_entityClass: any, data: any) => ({ ...data }));
      mockQueryRunner.manager.save = vi.fn(async (_entityClass: any, data: any) => {
        if (Array.isArray(data)) {
          return data.map((item) => ({
            ...item,
            id: item.id || `gen-id-${++statusCounter}`,
          }));
        }
        return {
          ...data,
          id: data.id || 'gen-single-id',
          created_at: new Date('2026-01-01'),
          updated_at: new Date('2026-01-01'),
        };
      });

      await service.create(mockUserId, {
        name: 'Dự án Đa dụng Kanban',
        key: 'DADDK',
        workspaceId: mockWorkspaceId,
        workflow: [
          { label: 'Cần làm', category: 'IN_PROGRESS' },
          { label: 'Đang làm', category: 'IN_PROGRESS' },
          { label: 'Kiểm tra', category: 'IN_PROGRESS' },
          { label: 'Hoàn thành', category: 'IN_PROGRESS' },
        ],
      });

      const transitionSaveCall = mockQueryRunner.manager.save.mock.calls.find(
        (call: any[]) => call[0] === WorkflowTransition,
      );
      expect(transitionSaveCall).toBeDefined();
      expect(transitionSaveCall[1]).toHaveLength(12); // 4 trạng thái => 4 * 3 cặp 2 chiều
    });
  });

  describe('findById - RBAC user permissions', () => {
    it('trả về currentUserRole và currentUserPermissions đúng cho MEMBER và OWNER', async () => {
      const baseProject = {
        id: 'proj-rbac-1',
        name: 'RBAC Proj',
        key: 'RBAC',
        color: 'bg-indigo-600',
        description: null,
        settings: {},
        methodology: ProjectMethodology.SCRUM,
        startDate: null,
        endDate: null,
        workspace_id: mockWorkspaceId,
        owner_id: 'owner-user',
        created_at: new Date(),
        updated_at: new Date(),
      } as Project;

      projectRepo.findOne = vi.fn().mockResolvedValue(baseProject);
      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: mockUserId,
        role: WorkspaceRole.MEMBER,
        roleEntity: { name: 'MEMBER', rolePermissions: [] },
      });
      projectMemberRepo.findOne = vi.fn().mockResolvedValue({
        project_id: baseProject.id,
        user_id: mockUserId,
        role: ProjectRole.MEMBER,
        roleEntity: {
          name: 'MEMBER',
          rolePermissions: [
            { permission: { code: 'TASK_WRITE' } },
            { permission: { code: 'COLLAB_AND_AI_USE' } },
            { permission: { code: 'PROJECT_VIEW_ONLY' } },
          ],
        },
      });

      const asMember = await service.findById(mockUserId, baseProject.id);
      expect(asMember.currentUserRole).toBe('MEMBER');
      expect(asMember.currentUserPermissions).toEqual([
        'TASK_WRITE',
        'COLLAB_AND_AI_USE',
        'PROJECT_VIEW_ONLY',
      ]);

      memberRepo.findOne = vi.fn().mockResolvedValue({
        workspace_id: mockWorkspaceId,
        user_id: 'owner-user',
        role: WorkspaceRole.OWNER,
      });
      const asOwner = await service.findById('owner-user', baseProject.id);
      expect(asOwner.currentUserRole).toBe('WORKSPACE_ADMIN');
      expect(asOwner.currentUserPermissions).toContain('PROJECT_MANAGE');
      expect(asOwner.currentUserPermissions).toContain('PROJECT_CONFIGURE');
      expect(asOwner.currentUserPermissions).toContain('SPRINT_MANAGE');
    });
  });
});
