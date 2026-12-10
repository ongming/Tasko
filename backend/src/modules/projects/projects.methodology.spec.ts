import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { ProjectsService } from './projects.service.js';
import { Project, ProjectMethodology } from './entities/project.entity.js';
import { Status } from './entities/status.entity.js';
import { WorkType } from './entities/work-type.entity.js';
import { ProjectMember } from './entities/project-member.entity.js';
import { Workflow } from './entities/workflow.entity.js';
import { WorkflowTransition } from './entities/workflow-transition.entity.js';
import { CustomField } from './entities/custom-field.entity.js';
import { Label } from './entities/label.entity.js';
import { StarredProject } from './entities/starred-project.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { Sprint, SprintStatus } from '../sprints/entities/sprint.entity.js';
import { Workspace } from '../workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../workspaces/enums/workspace-role.enum.js';
import { User } from '../auth/entities/user.entity.js';
import { Role } from '../rbac/entities/role.entity.js';
import { CreateProjectDto } from './dto/create-project.dto.js';

describe('ProjectsService - Methodology Creation & Switching Rules', () => {
  let service: ProjectsService;
  let projectRepo: Partial<Repository<Project>>;
  let workspaceRepo: Partial<Repository<Workspace>>;
  let memberRepo: Partial<Repository<WorkspaceMember>>;
  let sprintRepo: Partial<Repository<Sprint>>;
  let taskRepo: Partial<Repository<Task>>;
  let mockQueryRunner: any;

  const mockUserId = 'user-uuid-111';
  const mockWorkspaceId = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(async () => {
    projectRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      save: vi.fn(async (entity: any) => ({
        ...entity,
        id: entity.id || 'proj-uuid-333',
        created_at: entity.created_at || new Date('2026-01-01'),
        updated_at: entity.updated_at || new Date('2026-01-01'),
      })),
    };

    workspaceRepo = {
      findOne: vi.fn().mockResolvedValue({ id: mockWorkspaceId, name: 'WS' } as Workspace),
    };

    memberRepo = {
      findOne: vi.fn().mockResolvedValue({
        user_id: mockUserId,
        workspace_id: mockWorkspaceId,
        role: WorkspaceRole.OWNER,
      } as WorkspaceMember),
    };

    sprintRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
      remove: vi.fn(),
      delete: vi.fn(),
    };

    taskRepo = {
      remove: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      softRemove: vi.fn(),
    };

    mockQueryRunner = {
      connect: vi.fn(),
      startTransaction: vi.fn(),
      commitTransaction: vi.fn(),
      rollbackTransaction: vi.fn(),
      release: vi.fn(),
      manager: {
        create: vi.fn((_entity: any, data: any) => ({
          ...data,
          id: data.id || 'mock-created-id',
        })),
        save: vi.fn(async (_entity: any, data: any) => ({
          ...data,
          id: data.id || 'mock-saved-id',
          created_at: new Date('2026-01-01'),
          updated_at: new Date('2026-01-01'),
        })),
        findOne: vi.fn().mockResolvedValue({ id: 'role-1', name: 'OWNER' }),
      },
    };

    const mockDataSource = {
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(Status), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(WorkType), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(ProjectMember), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(Workflow), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(WorkflowTransition), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(CustomField), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(Workspace), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: memberRepo },
        { provide: getRepositoryToken(User), useValue: { findOne: vi.fn() } },
        { provide: getRepositoryToken(Role), useValue: { findOne: vi.fn() } },
        { provide: getRepositoryToken(Label), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(StarredProject), useValue: { find: vi.fn(), findOne: vi.fn() } },
        { provide: getRepositoryToken(Sprint), useValue: sprintRepo },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ProjectsService>(ProjectsService);
  });

  describe('CreateProjectDto & ProjectsService.create with methodology', () => {
    it('CreateProjectDto chấp nhận methodology hợp lệ và từ chối giá trị sai', async () => {
      const validDto = plainToInstance(CreateProjectDto, {
        name: 'Scrum Project',
        key: 'SCRM',
        workspaceId: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
      });
      const validErrors = await validate(validDto);
      expect(validErrors).toHaveLength(0);

      const invalidDto = plainToInstance(CreateProjectDto, {
        name: 'Invalid Project',
        key: 'INVL',
        workspaceId: mockWorkspaceId,
        methodology: 'WATERFALL',
      });
      const invalidErrors = await validate(invalidDto);
      expect(invalidErrors.length).toBeGreaterThan(0);
    });

    it('tạo project với methodology SCRUM lưu đúng enum và đồng bộ settings.method_id / views', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue(null);

      const result = await service.create(mockUserId, {
        name: 'Scrum App',
        key: 'SCRM',
        workspaceId: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
      });

      expect(result.methodology).toBe(ProjectMethodology.SCRUM);
      expect(result.settings?.method_id).toBe('scrum');
      expect(result.settings?.views).toContain('backlog');
    });

    it('tạo project với methodology SCRUMBAN lưu đúng enum và đồng bộ settings.method_id / views', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue(null);

      const result = await service.create(mockUserId, {
        name: 'Scrumban App',
        key: 'SCBN',
        workspaceId: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUMBAN,
      });

      expect(result.methodology).toBe(ProjectMethodology.SCRUMBAN);
      expect(result.settings?.method_id).toBe('scrumban');
      expect(result.settings?.views).toContain('backlog');
    });

    it('tạo project không truyền methodology giữ hành vi mặc định KANBAN', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue(null);

      const result = await service.create(mockUserId, {
        name: 'Default Kanban App',
        key: 'KANB',
        workspaceId: mockWorkspaceId,
      });

      expect(result.methodology).toBe(ProjectMethodology.KANBAN);
      expect(result.settings?.method_id).toBe('kanban');
    });
  });

  describe('ProjectsService.updateSettings - Methodology switching', () => {
    it('chặn đổi SCRUM -> KANBAN (400) khi còn Sprint ACTIVE', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
        settings: { method_id: 'scrum', views: ['control', 'board', 'backlog'] },
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue({
        id: 'sprint-active-1',
        project_id: 'proj-1',
        name: 'Sprint 1',
        status: SprintStatus.ACTIVE,
      } as Sprint);

      await expect(
        service.updateSettings(mockUserId, 'proj-1', {
          methodology: ProjectMethodology.KANBAN,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(projectRepo.save).not.toHaveBeenCalled();
    });

    it('chặn đổi SCRUMBAN -> KANBAN (400) khi còn Sprint ACTIVE', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUMBAN,
        settings: { method_id: 'scrumban', views: ['control', 'board', 'backlog'] },
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue({
        id: 'sprint-active-1',
        project_id: 'proj-1',
        name: 'Sprint 2',
        status: SprintStatus.ACTIVE,
      } as Sprint);

      await expect(
        service.updateSettings(mockUserId, 'proj-1', {
          methodology: ProjectMethodology.KANBAN,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(projectRepo.save).not.toHaveBeenCalled();
    });

    it('cho phép đổi SCRUM -> KANBAN khi không còn Sprint ACTIVE, gỡ sprint_id & xóa Sprint PLANNED nhưng giữ Sprint COMPLETED', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
        settings: { method_id: 'scrum', views: ['control', 'board', 'backlog', 'list'] },
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue(null);
      vi.mocked(sprintRepo.find!).mockResolvedValue([
        { id: 'sp-planned-1', project_id: 'proj-1', status: SprintStatus.PLANNED } as Sprint,
      ]);

      const result = await service.updateSettings(mockUserId, 'proj-1', {
        methodology: ProjectMethodology.KANBAN,
      });

      expect(result.methodology).toBe(ProjectMethodology.KANBAN);
      expect(result.settings?.method_id).toBe('kanban');
      expect(result.settings?.views).not.toContain('backlog');
      expect(result.settings?.views).toContain('list');
      expect(taskRepo.update).toHaveBeenCalledTimes(1);
      expect(sprintRepo.delete).toHaveBeenCalledTimes(1);
      expect(taskRepo.remove).not.toHaveBeenCalled();
      expect(taskRepo.delete).not.toHaveBeenCalled();
    });

    it('chặn updateSettings khi methodology và settings.method_id mâu thuẫn nhau', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
        settings: { method_id: 'scrum', views: ['control', 'board', 'backlog'] },
      } as Project);

      await expect(
        service.updateSettings(mockUserId, 'proj-1', {
          methodology: ProjectMethodology.KANBAN,
          settings: { method_id: 'scrum' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('chặn lách luật đổi sang Kanban bằng cách chỉ gửi settings.method_id khi còn Sprint ACTIVE', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
        settings: { method_id: 'scrum', views: ['control', 'board', 'backlog'] },
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue({
        id: 'sprint-active-1',
        project_id: 'proj-1',
        name: 'Sprint 1',
        status: SprintStatus.ACTIVE,
      } as Sprint);

      await expect(
        service.updateSettings(mockUserId, 'proj-1', {
          settings: { method_id: 'kanban' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép đổi SCRUM <-> SCRUMBAN ngay cả khi có Sprint ACTIVE và đồng bộ settings.method_id', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.SCRUM,
        settings: { method_id: 'scrum', views: ['control', 'board', 'backlog'] },
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue({
        id: 'sprint-active-1',
        project_id: 'proj-1',
        name: 'Sprint 1',
        status: SprintStatus.ACTIVE,
      } as Sprint);

      const result = await service.updateSettings(mockUserId, 'proj-1', {
        methodology: ProjectMethodology.SCRUMBAN,
      });

      expect(result.methodology).toBe(ProjectMethodology.SCRUMBAN);
      expect(result.settings?.method_id).toBe('scrumban');
      expect(result.settings?.views).toContain('backlog');
    });

    it('cho phép đổi KANBAN -> SCRUM và đồng bộ thêm backlog vào settings.views', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: 'proj-1',
        workspace_id: mockWorkspaceId,
        methodology: ProjectMethodology.KANBAN,
        settings: { method_id: 'kanban', views: ['control', 'board'] },
      } as Project);

      const result = await service.updateSettings(mockUserId, 'proj-1', {
        methodology: ProjectMethodology.SCRUM,
      });

      expect(result.methodology).toBe(ProjectMethodology.SCRUM);
      expect(result.settings?.method_id).toBe('scrum');
      expect(result.settings?.views).toContain('backlog');
    });
  });
});
