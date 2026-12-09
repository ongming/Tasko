import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TasksService } from './tasks.service.js';
import { TasksController } from './tasks.controller.js';
import { Task } from './entities/task.entity.js';
import { Status } from '../projects/entities/status.entity.js';
import { WorkType } from '../projects/entities/work-type.entity.js';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';
import { CustomField } from '../projects/entities/custom-field.entity.js';
import { CustomFieldValue } from './entities/custom-field-value.entity.js';
import { WorkflowTransition } from '../projects/entities/workflow-transition.entity.js';
import { Workflow } from '../projects/entities/workflow.entity.js';
import { Label } from '../projects/entities/label.entity.js';
import { TaskLabel } from '../projects/entities/task-label.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { Sprint } from '../sprints/entities/sprint.entity.js';

describe('Tasks Pagination & Controller Filter Preservation', () => {
  let service: TasksService;
  let mockQueryBuilder: any;

  const mockProjectId = 'project-uuid-111';

  beforeEach(async () => {
    mockQueryBuilder = {
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        {
          provide: getRepositoryToken(Task),
          useValue: { createQueryBuilder: vi.fn().mockReturnValue(mockQueryBuilder) },
        },
        { provide: getRepositoryToken(Status), useValue: {} },
        { provide: getRepositoryToken(WorkType), useValue: {} },
        {
          provide: getRepositoryToken(Project),
          useValue: { findOne: vi.fn().mockResolvedValue({ id: mockProjectId, key: 'PROJ' }) },
        },
        { provide: getRepositoryToken(CustomField), useValue: {} },
        {
          provide: getRepositoryToken(CustomFieldValue),
          useValue: {
            createQueryBuilder: vi.fn().mockReturnValue({
              leftJoinAndSelect: vi.fn().mockReturnThis(),
              where: vi.fn().mockReturnThis(),
              getMany: vi.fn().mockResolvedValue([]),
            }),
          },
        },
        { provide: getRepositoryToken(WorkflowTransition), useValue: {} },
        { provide: getRepositoryToken(Workflow), useValue: {} },
        { provide: getRepositoryToken(Label), useValue: {} },
        {
          provide: getRepositoryToken(TaskLabel),
          useValue: {
            find: vi.fn().mockResolvedValue([]),
            createQueryBuilder: vi.fn().mockReturnValue({
              leftJoinAndSelect: vi.fn().mockReturnThis(),
              where: vi.fn().mockReturnThis(),
              getMany: vi.fn().mockResolvedValue([]),
            }),
          },
        },
        { provide: getRepositoryToken(ProjectMember), useValue: {} },
        { provide: getRepositoryToken(WorkspaceMember), useValue: {} },
        { provide: getRepositoryToken(Sprint), useValue: {} },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  it('getTasksPaginated áp dụng skip/take, khóa sắp xếp phụ task.id và trả về data + meta', async () => {
    mockQueryBuilder.getManyAndCount.mockResolvedValue([[{ id: 't-3', title: 'Task 3' }], 25]);

    const res = await (service as any).getTasksPaginated(mockProjectId, {
      page: 2,
      limit: 10,
    });

    expect(mockQueryBuilder.addOrderBy).toHaveBeenCalledWith('task.id', 'ASC');
    expect(mockQueryBuilder.skip).toHaveBeenCalledWith(10);
    expect(mockQueryBuilder.take).toHaveBeenCalledWith(10);
    expect(res.data).toHaveLength(1);
    expect(res.meta).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
  });

  it('getTasksPaginated trả về mảng rỗng khi page vượt totalPages', async () => {
    mockQueryBuilder.getManyAndCount.mockResolvedValue([[], 5]);

    const res = await (service as any).getTasksPaginated(mockProjectId, {
      page: 10,
      limit: 20,
    });

    expect(res.data).toEqual([]);
    expect(res.meta).toEqual({
      total: 5,
      page: 10,
      limit: 20,
      totalPages: 1,
    });
  });

  it('TasksController.getTasks giữ nguyên bộ lọc khác khi truyền isBacklog cùng object query', async () => {
    const getTasksPaginatedMock = vi.fn().mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, limit: 50, totalPages: 0 },
    });
    const controller = new TasksController({
      getTasks: vi.fn(),
      getTasksPaginated: getTasksPaginatedMock,
    } as any);

    await controller.getTasks(
      mockProjectId,
      { isBacklog: 'true', search: 'login', priority: 'HIGH' as any, page: 1, limit: 20 },
      'true',
    );

    expect(getTasksPaginatedMock).toHaveBeenCalledWith(
      mockProjectId,
      expect.objectContaining({
        isBacklog: 'true',
        search: 'login',
        priority: 'HIGH',
        page: 1,
        limit: 20,
      }),
    );
  });
});
