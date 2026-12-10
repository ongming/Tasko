import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { TasksService } from './tasks.service.js';
import { CreateTaskDto } from './dto/task.dto.js';
import { Task, TaskPriority } from './entities/task.entity.js';
import { Status, StatusCategory } from '../projects/entities/status.entity.js';
import { WorkType } from '../projects/entities/work-type.entity.js';
import { Project, ProjectMethodology } from '../projects/entities/project.entity.js';
import { ProjectMember, ProjectRole } from '../projects/entities/project-member.entity.js';
import { CustomField, CustomFieldType } from '../projects/entities/custom-field.entity.js';
import { CustomFieldValue } from './entities/custom-field-value.entity.js';
import { WorkflowTransition } from '../projects/entities/workflow-transition.entity.js';
import { Workflow } from '../projects/entities/workflow.entity.js';
import { Label } from '../projects/entities/label.entity.js';
import { TaskLabel } from '../projects/entities/task-label.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { Sprint, SprintStatus } from '../sprints/entities/sprint.entity.js';

describe('TasksService - Unit Tests', () => {
  let service: TasksService;
  let taskRepo: Partial<Repository<Task>>;
  let statusRepo: Partial<Repository<Status>>;
  let workTypeRepo: Partial<Repository<WorkType>>;
  let projectRepo: Partial<Repository<Project>>;
  let customFieldRepo: Partial<Repository<CustomField>>;
  let customFieldValueRepo: Partial<Repository<CustomFieldValue>>;
  let workflowTransitionRepo: Partial<Repository<WorkflowTransition>>;
  let workflowRepo: Partial<Repository<Workflow>>;
  let labelRepo: Partial<Repository<Label>>;
  let taskLabelRepo: Partial<Repository<TaskLabel>>;
  let projectMemberRepo: Partial<Repository<ProjectMember>>;
  let workspaceMemberRepo: Partial<Repository<WorkspaceMember>>;
  let sprintRepo: Partial<Repository<Sprint>>;

  const mockProjectId = 'project-uuid-111';
  const mockTaskId = 'task-uuid-333';

  const mockQueryBuilder = {
    leftJoinAndSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    getMany: vi.fn().mockResolvedValue([]),
  };

  beforeEach(async () => {
    taskRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: mockTaskId })),
      save: vi.fn(async (entity: any) => ({ ...entity, id: entity.id || mockTaskId })),
      count: vi.fn(),
      remove: vi.fn(),
      createQueryBuilder: vi.fn().mockReturnValue(mockQueryBuilder),
    };

    statusRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      count: vi.fn(),
    };

    workTypeRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
    };

    projectRepo = {
      findOne: vi.fn().mockResolvedValue({ id: mockProjectId, key: 'PROJ' } as Project),
    };

    customFieldRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      count: vi.fn(),
    };

    customFieldValueRepo = {
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn(),
      create: vi.fn((data: any) => ({ ...data, id: 'cfv-uuid-1' })),
      save: vi.fn(async (entity: any) => entity),
      createQueryBuilder: vi.fn().mockReturnValue({
        leftJoinAndSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getMany: vi.fn().mockResolvedValue([]),
      }),
    };

    workflowTransitionRepo = {
      findOne: vi.fn(),
      find: vi.fn(),
      count: vi.fn().mockResolvedValue(1),
    };

    workflowRepo = {
      findOne: vi.fn().mockResolvedValue(null),
    };

    labelRepo = {
      find: vi.fn().mockResolvedValue([]),
    };

    taskLabelRepo = {
      find: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((data: any) => ({ ...data, id: 'tl-mock-id' })),
      save: vi.fn(async (data: any) => data),
    };

    projectMemberRepo = {
      findOne: vi.fn().mockResolvedValue(null),
    };

    workspaceMemberRepo = {
      findOne: vi.fn().mockResolvedValue(null),
    };

    sprintRepo = {
      findOne: vi.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: getRepositoryToken(Task), useValue: taskRepo },
        { provide: getRepositoryToken(Status), useValue: statusRepo },
        { provide: getRepositoryToken(WorkType), useValue: workTypeRepo },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(CustomField), useValue: customFieldRepo },
        { provide: getRepositoryToken(CustomFieldValue), useValue: customFieldValueRepo },
        { provide: getRepositoryToken(WorkflowTransition), useValue: workflowTransitionRepo },
        { provide: getRepositoryToken(Workflow), useValue: workflowRepo },
        { provide: getRepositoryToken(Label), useValue: labelRepo },
        { provide: getRepositoryToken(TaskLabel), useValue: taskLabelRepo },
        { provide: getRepositoryToken(ProjectMember), useValue: projectMemberRepo },
        { provide: getRepositoryToken(WorkspaceMember), useValue: workspaceMemberRepo },
        { provide: getRepositoryToken(Sprint), useValue: sprintRepo },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  describe('createTask', () => {
    it('tạo task thành công với status mặc định', async () => {
      vi.mocked(taskRepo.count!).mockResolvedValue(0);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({ id: 'status-1', name: 'Backlog', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue(null);
      vi.mocked(taskRepo.create!).mockReturnValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-1',
        title: 'Task mới',
        priority: TaskPriority.MEDIUM,
        status_id: 'status-1',
      } as Task);
      vi.mocked(taskRepo.save!).mockResolvedValue({ id: mockTaskId } as Task);
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-1',
        title: 'Task mới',
        status: { id: 'status-1', name: 'Backlog', category: 'TODO', color: '#ccc' },
        type: null,
        assignee: null,
        reporter: null,
        priority: TaskPriority.MEDIUM,
        position: 1000,
      } as any);

      const result = await service.createTask('user-1', mockProjectId, { title: 'Task mới' });
      expect(result.taskKey).toBe('PROJ-1');
    });

    it('ném BadRequestException khi thiếu trường CustomField có isRequired = true', async () => {
      vi.mocked(customFieldRepo.find!).mockResolvedValue([
        {
          id: 'cf-req-1',
          name: 'Story Points Estimate',
          fieldType: CustomFieldType.NUMBER,
          isRequired: true,
          projectId: mockProjectId,
        } as CustomField,
      ]);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task thiếu custom field bắt buộc',
          customFields: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lưu CustomFieldValue thành công khi tạo task có customFields hợp lệ', async () => {
      vi.mocked(customFieldRepo.find!).mockResolvedValue([
        {
          id: 'cf-req-1',
          name: 'Release Date',
          fieldType: CustomFieldType.DATE,
          isRequired: true,
          projectId: mockProjectId,
        } as CustomField,
      ]);
      vi.mocked(taskRepo.count!).mockResolvedValue(1);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({ id: 'status-1', name: 'To Do' } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue({ id: 'wt-1', name: 'Task' } as WorkType);
      vi.mocked(taskRepo.save!).mockResolvedValue({ id: mockTaskId } as Task);
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-2',
        title: 'Task có Custom Field',
        status: { id: 'status-1', name: 'To Do', category: 'TODO', color: '#ccc' },
        type: null,
        assignee: null,
        reporter: null,
      } as any);

      const result = await service.createTask('user-1', mockProjectId, {
        title: 'Task có Custom Field',
        customFields: [{ customFieldId: 'cf-req-1', value: '2026-12-01' }],
      });

      expect(customFieldValueRepo.save).toHaveBeenCalled();
      expect(result.id).toBe(mockTaskId);
    });

    it('ném NotFoundException khi parentTaskId không tồn tại', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Subtask thất bại',
          parentTaskId: 'non-existent-parent',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('ném BadRequestException khi công việc cha không thuộc dự án này', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: 'parent-other-proj',
        project_id: 'different-project-id',
      } as Task);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Subtask khác dự án',
          parentTaskId: 'parent-other-proj',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ném BadRequestException khi công việc cha đã là subtask', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: 'parent-subtask',
        project_id: mockProjectId,
        parent_task_id: 'grandparent-task',
      } as Task);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Subtask lồng 2 cấp',
          parentTaskId: 'parent-subtask',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('moveTask', () => {
    it('sắp xếp lại trong cùng 1 cột không bị chặn bởi WIP Limit hay Workflow Transition', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-1',
        position: 1000,
        status: { id: 'status-1', name: 'In Progress' },
        type: { id: 'wt-1', name: 'Bug', workflowId: 'wf-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce(mockTask);
      vi.mocked(taskRepo.save!).mockResolvedValue({ ...mockTask, position: 2500 });
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        ...mockTask,
        position: 2500,
      });

      // Di chuyển trong cùng cột status-1
      const result = await service.moveTask('user-1', mockTaskId, {
        statusId: 'status-1',
        position: 2500,
      });

      expect(result.position).toBe(2500);
      expect(workflowTransitionRepo.findOne).not.toHaveBeenCalled();
      expect(taskRepo.count).not.toHaveBeenCalled();
    });

    it('ném BadRequestException khi chuyển sang cột khác vi phạm WorkflowTransition', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-strict-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-done',
        name: 'Done',
        project_id: mockProjectId,
      } as Status);

      // Workflow Transition từ To Do -> Done không tồn tại
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.moveTask('user-1', mockTaskId, {
          toStatusId: 'status-done',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('áp dụng Workflow duy nhất của dự án khi task chưa có type hoặc workType chưa gán workflowId', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'Cần làm' },
        type: null,
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-review',
        name: 'Kiểm tra',
        project_id: mockProjectId,
      } as Status);
      vi.mocked(workflowRepo.findOne!).mockResolvedValue({
        id: 'wf-project-default',
        projectId: mockProjectId,
      } as Workflow);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.moveTask('user-1', mockTaskId, {
          toStatusId: 'status-review',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép chuyển trạng thái tự do mặc định khi workflow chưa nối bước chuyển nào (0 transitions)', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: {
          id: 'status-todo',
          name: 'Cần làm',
          category: StatusCategory.TODO,
          position: 1000,
        },
        type: null,
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-done',
        name: 'Hoàn thành',
        category: StatusCategory.DONE,
        position: 4000,
        project_id: mockProjectId,
      } as Status);
      vi.mocked(workflowRepo.findOne!).mockResolvedValue({
        id: 'wf-project-empty',
        projectId: mockProjectId,
      } as Workflow);
      vi.mocked(workflowTransitionRepo.count!).mockResolvedValue(0);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.moveTask('user-1', mockTaskId, {
          toStatusId: 'status-done',
        }),
      ).resolves.toBeDefined();
      expect(taskRepo.save).toHaveBeenCalled();
    });

    it('chặn cứng (400 BadRequestException) khi kéo ngược về trạng thái trước đó nếu không có trong ma trận Workflow', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-in-progress',
        status: {
          id: 'status-in-progress',
          name: 'Đang làm',
          category: StatusCategory.IN_PROGRESS,
          position: 2000,
        },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-strict-1' },
      } as any;

      const todoStatus = {
        id: 'status-todo',
        name: 'Cần làm',
        category: StatusCategory.TODO,
        position: 1000,
        project_id: mockProjectId,
      } as Status;

      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue(todoStatus);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.moveTask('user-1', mockTaskId, {
          toStatusId: 'status-todo',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(taskRepo.save).not.toHaveBeenCalled();
    });

    it('ném BadRequestException khi chuyển sang cột đích đã đạt giới hạn WIP limit', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 3,
      } as Status);

      // Transition hợp lệ
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue({
        id: 'trans-1',
        workflowId: 'wf-1',
        fromStatusId: 'status-todo',
        toStatusId: 'status-in-progress',
      } as any);

      // Cột In Progress đã có 3 task (đạt giới hạn WIP 3)
      vi.mocked(taskRepo.count!).mockResolvedValue(3);

      await expect(
        service.moveTask('user-1', mockTaskId, {
          toStatusId: 'status-in-progress',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('chuyển cột thành công khi quy trình cho phép và chưa vượt WIP limit', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 5,
      } as Status);

      // Transition hợp lệ
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue({
        id: 'trans-1',
        workflowId: 'wf-1',
        fromStatusId: 'status-todo',
        toStatusId: 'status-in-progress',
      } as any);

      // Cột hiện có 2 task < 5
      vi.mocked(taskRepo.count!).mockResolvedValue(2);
      vi.mocked(taskRepo.save!).mockResolvedValue({
        ...mockTask,
        status_id: 'status-in-progress',
        position: 3000,
      });
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        ...mockTask,
        status_id: 'status-in-progress',
        position: 3000,
        status: { id: 'status-in-progress', name: 'In Progress' },
      });

      const result = await service.moveTask('user-1', mockTaskId, {
        toStatusId: 'status-in-progress',
        position: 3000,
      });

      expect(result.statusId).toBe('status-in-progress');
      expect(result.position).toBe(3000);
    });
  });

  describe('updateTask', () => {
    it('ném BadRequestException khi cập nhật statusId vi phạm WorkflowTransition', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-strict-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-done',
        name: 'Done',
        project_id: mockProjectId,
      } as Status);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue(null);

      await expect(
        service.updateTask('user-1', mockTaskId, {
          statusId: 'status-done',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('ném BadRequestException khi cập nhật statusId vượt quá WIP limit', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-1' },
      } as any;

      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 2,
      } as Status);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue({} as any);
      vi.mocked(taskRepo.count!).mockResolvedValue(2); // đã đủ 2

      await expect(
        service.updateTask('user-1', mockTaskId, {
          statusId: 'status-in-progress',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('deleteTask', () => {
    it('xóa task thành công khi user là người tạo công việc', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        reporter_id: 'user-1',
      } as Task;
      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(taskRepo.remove!).mockResolvedValue(mockTask);

      const result = await service.deleteTask('user-1', mockTaskId);
      expect(result).toEqual({ success: true });
    });

    it('chặn MEMBER xóa task do người khác tạo (ForbiddenException)', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        reporter_id: 'author-user',
      } as Task;
      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        workspace_id: 'ws-1',
        owner_id: 'owner-user',
      } as Project);
      vi.mocked(workspaceMemberRepo.findOne!).mockResolvedValue({
        workspace_id: 'ws-1',
        user_id: 'member-user',
      } as any);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValue({
        project_id: mockProjectId,
        user_id: 'member-user',
        role: ProjectRole.MEMBER,
        roleEntity: { name: 'MEMBER', rolePermissions: [] },
      } as any);

      await expect(service.deleteTask('member-user', mockTaskId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('cho phép Chủ dự án (OWNER) xóa task do người khác tạo', async () => {
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        reporter_id: 'author-user',
      } as Task;
      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        workspace_id: 'ws-1',
        owner_id: 'owner-user',
      } as Project);
      vi.mocked(taskRepo.remove!).mockResolvedValue(mockTask);

      const result = await service.deleteTask('owner-user', mockTaskId);
      expect(result).toEqual({ success: true });
    });

    it('ném NotFoundException khi task không tồn tại', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValue(null);
      await expect(service.deleteTask('user-1', 'non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('Labels on Task', () => {
    it('gắn nhãn hợp lệ cho task khi tạo mới và trả về danh sách labels', async () => {
      vi.mocked(taskRepo.count!).mockResolvedValue(0);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({ id: 'status-1', name: 'Backlog', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue(null);
      vi.mocked(labelRepo.find!).mockResolvedValue([
        { id: 'label-1', projectId: mockProjectId, name: 'Frontend', color: '#4f46e5' } as Label,
      ]);
      vi.mocked(taskLabelRepo.find!).mockResolvedValueOnce([
        { label: { id: 'label-1', name: 'Frontend', color: '#4f46e5' } } as any,
      ]);
      vi.mocked(taskRepo.create!).mockReturnValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-1',
        title: 'Task có nhãn',
        priority: TaskPriority.MEDIUM,
        status_id: 'status-1',
      } as Task);
      vi.mocked(taskRepo.save!).mockResolvedValue({ id: mockTaskId } as Task);
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-1',
        title: 'Task có nhãn',
        status: { id: 'status-1', name: 'Backlog', category: 'TODO', color: '#ccc' },
        type: null,
        assignee: null,
        reporter: null,
        priority: TaskPriority.MEDIUM,
        position: 1000,
        taskLabels: [
          { label: { id: 'label-1', name: 'Frontend', color: '#4f46e5' } },
        ],
      } as any);

      const result = await service.createTask('user-1', mockProjectId, {
        title: 'Task có nhãn',
        labelIds: ['label-1'],
      });

      expect(taskLabelRepo.delete).toHaveBeenCalledWith({ taskId: mockTaskId });
      expect(taskLabelRepo.save).toHaveBeenCalled();
      expect(result.labels).toEqual([{ id: 'label-1', name: 'Frontend', color: '#4f46e5' }]);
    });

    it('lọc danh sách task theo labelId trong getTasks', async () => {
      await service.getTasks(mockProjectId, { labelId: 'label-1' });
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('EXISTS'),
        { labelId: 'label-1' },
      );
    });
  });

  describe('Module hierarchy rules', () => {
    it('chặn chuyển đổi qua lại giữa Module và Task thường khi updateTask', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: mockProjectId,
        type_id: 'wt-task',
        type: { id: 'wt-task', name: 'Task', isModule: false },
      } as any);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({
        id: 'wt-module',
        project_id: mockProjectId,
        name: 'Module',
        isModule: true,
      } as any);

      await expect(
        service.updateTask('user-1', mockTaskId, { typeId: 'wt-module' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('chặn gán moduleId trỏ tới một task không phải Module', async () => {
      vi.mocked(taskRepo.count!).mockResolvedValue(0);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({ id: 'status-1', name: 'To Do', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue({ id: 'wt-task', isModule: false } as WorkType);
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: 'not-a-module',
        project_id: mockProjectId,
        type: { id: 'wt-task', isModule: false },
      } as any);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task con',
          typeId: 'wt-task',
          moduleId: 'not-a-module',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('chặn IDOR khi truy cập/xóa task thuộc dự án khác với projectIdentifier trên URL', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: 'other-project-uuid',
        reporter_id: 'user-1',
        subtasks: [],
      } as any);
      vi.mocked(projectRepo.findOne!).mockResolvedValueOnce({
        id: mockProjectId,
        key: 'PROJ',
      } as any);

      await expect(
        service.deleteTask('user-1', mockTaskId, mockProjectId),
      ).rejects.toThrow(NotFoundException);
    });

    it('chặn IDOR khi moveTask trỏ tới task thuộc dự án khác với projectIdentifier trên URL', async () => {
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: 'other-project-uuid',
        status_id: 'status-todo',
      } as any);
      vi.mocked(projectRepo.findOne!).mockResolvedValueOnce({
        id: mockProjectId,
        key: 'PROJ',
      } as any);

      await expect(
        service.moveTask('user-1', mockProjectId, mockTaskId, { toStatusId: 'status-done' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('chặn IDOR khi createTask truyền sprintId, statusId, typeId, assigneeId hoặc customFieldId không thuộc dự án', async () => {
      vi.mocked(taskRepo.count!).mockResolvedValue(0);

      // statusId không thuộc dự án
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce(null);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task test',
          statusId: 'foreign-status',
        }),
      ).rejects.toThrow(NotFoundException);

      // typeId không thuộc dự án
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'status-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce(null);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task test',
          typeId: 'foreign-type',
        }),
      ).rejects.toThrow(BadRequestException);

      // sprintId không thuộc dự án
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'status-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({ id: 'wt-1', isModule: false } as WorkType);
      vi.mocked(sprintRepo.findOne!).mockResolvedValueOnce(null);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task test',
          sprintId: 'foreign-sprint',
        }),
      ).rejects.toThrow(BadRequestException);

      // assigneeId không thuộc dự án
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'status-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({ id: 'wt-1', isModule: false } as WorkType);
      vi.mocked(projectMemberRepo.findOne!).mockResolvedValueOnce(null);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task test',
          assigneeId: 'outsider-user',
        }),
      ).rejects.toThrow(BadRequestException);

      // customFieldId không thuộc dự án
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'status-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({ id: 'wt-1', isModule: false } as WorkType);
      vi.mocked(customFieldRepo.find!).mockResolvedValue([]);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task test',
          customFields: [{ customFieldId: 'foreign-cf', value: 'x' }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('WIP Limit by Methodology (KANBAN / SCRUMBAN / SCRUM)', () => {
    it('KANBAN: createTask bị chặn (400) khi cột đạt WIP limit', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.KANBAN,
      } as Project);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 2,
      } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue({ id: 'wt-1', isModule: false } as WorkType);
      vi.mocked(taskRepo.count!).mockResolvedValueOnce(5).mockResolvedValueOnce(2);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Over WIP Task',
          statusId: 'status-in-progress',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('SCRUMBAN: moveTask kiểm tra WIP limit theo phạm vi sprint_id của task', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.SCRUMBAN,
      } as Project);
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        sprint_id: 'sprint-1',
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-1' },
      } as any;
      vi.mocked(taskRepo.findOne!).mockResolvedValue(mockTask);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 2,
      } as Status);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue({ id: 'tr-1' } as any);
      vi.mocked(taskRepo.count!).mockResolvedValue(2);

      await expect(
        service.moveTask('user-1', mockTaskId, { toStatusId: 'status-in-progress' }),
      ).rejects.toThrow(BadRequestException);

      expect(taskRepo.count).toHaveBeenCalledWith({
        where: {
          project_id: mockProjectId,
          status_id: 'status-in-progress',
          sprint_id: 'sprint-1',
        },
      });
    });

    it('SCRUM: moveTask không ép cứng WIP limit ngay cả khi cột có wipLimit', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.SCRUM,
      } as Project);
      const mockTask = {
        id: mockTaskId,
        project_id: mockProjectId,
        sprint_id: 'sprint-1',
        status_id: 'status-todo',
        status: { id: 'status-todo', name: 'To Do' },
        type: { id: 'wt-1', name: 'Task', workflowId: 'wf-1' },
      } as any;
      vi.mocked(taskRepo.findOne!)
        .mockResolvedValueOnce(mockTask)
        .mockResolvedValueOnce({
          ...mockTask,
          status_id: 'status-in-progress',
          status: { id: 'status-in-progress', name: 'In Progress' },
        });
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'status-in-progress',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 1,
      } as Status);
      vi.mocked(workflowTransitionRepo.findOne!).mockResolvedValue({ id: 'tr-1' } as any);
      vi.mocked(taskRepo.count!).mockResolvedValue(10);

      const result = await service.moveTask('user-1', mockTaskId, {
        toStatusId: 'status-in-progress',
      });
      expect(result.statusId).toBe('status-in-progress');
    });
  });

  describe('P1 Group 2 — Validation, WIP exclusions, completed_at, Sprint & Hierarchy rules', () => {
    it('CreateTaskDto chặn title > 255 ký tự, storyPoints âm, estimatedHours âm hoặc > 999999.99', async () => {
      const invalidDto = plainToInstance(CreateTaskDto, {
        title: 'A'.repeat(256),
        storyPoints: -1,
        estimatedHours: 1000000,
      });
      const errors = await validate(invalidDto);
      const props = errors.map((e) => e.property);
      expect(props).toContain('title');
      expect(props).toContain('storyPoints');
      expect(props).toContain('estimatedHours');
    });

    it('chặn gán task vào Sprint trên dự án KANBAN hoặc vào Sprint đã COMPLETED', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValueOnce({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.KANBAN,
      } as Project);
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'st-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({ id: 'wt-1', isModule: false } as WorkType);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task Kanban Sprint',
          sprintId: 'sprint-1',
        }),
      ).rejects.toThrow('Dự án Kanban không hỗ trợ gán công việc vào Sprint!');

      vi.mocked(projectRepo.findOne!).mockResolvedValueOnce({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.SCRUM,
      } as Project);
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({ id: 'st-1', is_default: true } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({ id: 'wt-1', isModule: false } as WorkType);
      vi.mocked(sprintRepo.findOne!).mockResolvedValueOnce({
        id: 'sprint-done',
        project_id: mockProjectId,
        status: SprintStatus.COMPLETED,
      } as Sprint);

      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Task Done Sprint',
          sprintId: 'sprint-done',
        }),
      ).rejects.toThrow('Không thể gán công việc vào Sprint đã hoàn thành');
    });

    it('WIP Limit bỏ qua Module và Subtask, và kiểm tra khi đổi sprintId trong SCRUMBAN', async () => {
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.KANBAN,
      } as Project);
      vi.mocked(statusRepo.findOne!).mockResolvedValue({
        id: 'st-wip',
        name: 'In Progress',
        project_id: mockProjectId,
        wipLimit: 1,
      } as Status);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValue({
        id: 'wt-mod',
        isModule: true,
      } as WorkType);
      vi.mocked(taskRepo.count!).mockResolvedValue(5); // vượt WIP = 1 nhưng là Module
      vi.mocked(taskRepo.save!).mockResolvedValue({ id: mockTaskId } as Task);
      vi.mocked(taskRepo.findOne!).mockResolvedValue({
        id: mockTaskId,
        project_id: mockProjectId,
        task_key: 'PROJ-6',
        title: 'Module B',
        status: { id: 'st-wip', name: 'In Progress', category: StatusCategory.IN_PROGRESS },
        type: { id: 'wt-mod', name: 'Module', isModule: true },
      } as any);

      // Module không bị WIP chặn
      const createdModule = await service.createTask('user-1', mockProjectId, {
        title: 'Module B',
        typeId: 'wt-mod',
        statusId: 'st-wip',
      });
      expect(createdModule.id).toBe(mockTaskId);

      // SCRUMBAN: moveTask chỉ đổi sprintId (cùng cột) vẫn phải kiểm tra WIP limit ở sprint đích
      vi.mocked(projectRepo.findOne!).mockResolvedValue({
        id: mockProjectId,
        key: 'PROJ',
        methodology: ProjectMethodology.SCRUMBAN,
      } as Project);
      vi.mocked(sprintRepo.findOne!).mockResolvedValue({
        id: 'sprint-2',
        project_id: mockProjectId,
        status: SprintStatus.ACTIVE,
      } as Sprint);
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: mockProjectId,
        sprint_id: 'sprint-1',
        status_id: 'st-wip',
        parent_task_id: null,
        status: { id: 'st-wip', name: 'In Progress', wipLimit: 1, project_id: mockProjectId },
        type: { id: 'wt-1', isModule: false },
      } as any);
      vi.mocked(taskRepo.count!).mockResolvedValueOnce(1);

      await expect(
        service.moveTask('user-1', mockTaskId, { sprintId: 'sprint-2' }),
      ).rejects.toThrow('WIP Limit');
    });

    it('cập nhật completed_at khi vào DONE và reset null khi rời DONE', async () => {
      const taskInProgress = {
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'st-prog',
        completed_at: null as Date | null,
        status: { id: 'st-prog', name: 'In Progress', category: StatusCategory.IN_PROGRESS },
        type: { id: 'wt-1', isModule: false, workflowId: null },
      } as any;
      vi.mocked(taskRepo.findOne!)
        .mockResolvedValueOnce(taskInProgress)
        .mockResolvedValueOnce({
          ...taskInProgress,
          status_id: 'st-done',
          status: { id: 'st-done', name: 'Done', category: StatusCategory.DONE },
          completed_at: new Date(),
        });
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({
        id: 'st-done',
        name: 'Done',
        category: StatusCategory.DONE,
        project_id: mockProjectId,
      } as Status);

      await service.moveTask('user-1', mockTaskId, { toStatusId: 'st-done' });
      expect(taskInProgress.completed_at).toBeInstanceOf(Date);

      // Rời DONE -> reset null
      const taskDone = {
        ...taskInProgress,
        status_id: 'st-done',
        status: { id: 'st-done', name: 'Done', category: StatusCategory.DONE },
      };
      vi.mocked(taskRepo.findOne!)
        .mockResolvedValueOnce(taskDone)
        .mockResolvedValueOnce({
          ...taskDone,
          status_id: 'st-prog',
          status: { id: 'st-prog', name: 'In Progress', category: StatusCategory.IN_PROGRESS },
          completed_at: null,
        });
      vi.mocked(statusRepo.findOne!).mockResolvedValueOnce({
        id: 'st-prog',
        name: 'In Progress',
        category: StatusCategory.IN_PROGRESS,
        project_id: mockProjectId,
      } as Status);

      await service.moveTask('user-1', mockTaskId, { toStatusId: 'st-prog' });
      expect(taskDone.completed_at).toBeNull();
    });

    it('bảo toàn phân cấp Module -> Task -> Subtask và gỡ module_id khi xóa Module', async () => {
      // 1. createTask chặn parentTaskId trỏ tới Module
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: 'mod-1',
        project_id: mockProjectId,
        type: { id: 'wt-mod', isModule: true },
      } as any);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Bad Subtask',
          parentTaskId: 'mod-1',
        }),
      ).rejects.toThrow('Không thể chọn Module làm công việc cha');

      // 2. updateTask chặn biến Module thành Subtask
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: 'mod-1',
        project_id: mockProjectId,
        type: { id: 'wt-mod', isModule: true },
      } as any);
      await expect(
        service.updateTask('user-1', 'mod-1', { parentTaskId: 'other-task' }),
      ).rejects.toThrow('Module không thể trở thành công việc con');

      // 3. updateTask chặn gán parentTaskId lên task đang có subtask con (tránh cây 3 cấp)
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: 'task-with-kids',
        project_id: mockProjectId,
        type: { id: 'wt-task', isModule: false },
      } as any);
      vi.mocked(taskRepo.count!).mockResolvedValueOnce(2);
      await expect(
        service.updateTask('user-1', 'task-with-kids', { parentTaskId: 'parent-1' }),
      ).rejects.toThrow('tối đa 1 cấp subtask');

      // 4. updateTask chặn đổi typeId sang WorkType có Workflow không chứa status hiện tại
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'st-legacy',
        type_id: 'wt-old',
        type: { id: 'wt-old', isModule: false, workflowId: 'wf-1' },
      } as any);
      vi.mocked(workTypeRepo.findOne!).mockResolvedValueOnce({
        id: 'wt-new',
        project_id: mockProjectId,
        isModule: false,
        workflowId: 'wf-2',
      } as WorkType);
      vi.mocked(workflowTransitionRepo.find!).mockResolvedValueOnce([
        { fromStatusId: 'st-a', toStatusId: 'st-b' } as WorkflowTransition,
      ]);
      await expect(
        service.updateTask('user-1', mockTaskId, { typeId: 'wt-new' }),
      ).rejects.toThrow('không thuộc quy trình');

      // 5. deleteTask khi xóa Module tự gỡ module_id = null trên các task con
      taskRepo.update = vi.fn().mockResolvedValue(undefined);
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: 'mod-del',
        project_id: mockProjectId,
        reporter_id: 'user-1',
        subtasks: [],
        type: { id: 'wt-mod', isModule: true },
      } as any);
      await service.deleteTask('user-1', 'mod-del');
      expect(taskRepo.update).toHaveBeenCalledWith(
        { project_id: mockProjectId, module_id: 'mod-del' },
        { module_id: null },
      );
    });

    it('kiểm tra ngày startDate <= dueDate và kiểu dữ liệu CustomField (NUMBER, DATE, SELECT, isRequired)', async () => {
      // dueDate < startDate
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Bad Dates',
          startDate: '2026-05-10',
          dueDate: '2026-05-01',
        }),
      ).rejects.toThrow('dueDate');

      // CustomField NUMBER sai kiểu
      vi.mocked(customFieldRepo.find!).mockResolvedValueOnce([
        {
          id: 'cf-num',
          name: 'Budget',
          fieldType: CustomFieldType.NUMBER,
          isRequired: false,
          projectId: mockProjectId,
        } as CustomField,
      ]);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Bad Number CF',
          customFields: [{ customFieldId: 'cf-num', value: 'not-a-number' }],
        }),
      ).rejects.toThrow('NUMBER');

      // CustomField SELECT sai option
      vi.mocked(customFieldRepo.find!).mockResolvedValueOnce([
        {
          id: 'cf-sel',
          name: 'Env',
          fieldType: CustomFieldType.SELECT,
          options: ['DEV', 'PROD'],
          isRequired: false,
          projectId: mockProjectId,
        } as CustomField,
      ]);
      await expect(
        service.createTask('user-1', mockProjectId, {
          title: 'Bad Select CF',
          customFields: [{ customFieldId: 'cf-sel', value: 'STAGING' }],
        }),
      ).rejects.toThrow('SELECT');

      // updateTask chặn xóa rỗng trường isRequired
      vi.mocked(taskRepo.findOne!).mockResolvedValueOnce({
        id: mockTaskId,
        project_id: mockProjectId,
        status_id: 'st-1',
        type: { id: 'wt-1', isModule: false },
      } as any);
      vi.mocked(customFieldRepo.find!).mockResolvedValueOnce([
        {
          id: 'cf-req',
          name: 'Customer',
          fieldType: CustomFieldType.TEXT,
          isRequired: true,
          projectId: mockProjectId,
        } as CustomField,
      ]);
      await expect(
        service.updateTask('user-1', mockTaskId, {
          customFields: [{ customFieldId: 'cf-req', value: '   ' }],
        }),
      ).rejects.toThrow('không được để trống');
    });
  });
});
