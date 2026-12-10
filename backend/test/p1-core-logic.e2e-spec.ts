import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { User } from '../src/modules/auth/entities/user.entity.js';
import { Workspace } from '../src/modules/workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../src/modules/workspaces/entities/workspace-member.entity.js';
import { Project, ProjectMethodology } from '../src/modules/projects/entities/project.entity.js';
import { ProjectMember } from '../src/modules/projects/entities/project-member.entity.js';
import { Status, StatusCategory } from '../src/modules/projects/entities/status.entity.js';
import { WorkType } from '../src/modules/projects/entities/work-type.entity.js';
import { Workflow } from '../src/modules/projects/entities/workflow.entity.js';
import { WorkflowTransition } from '../src/modules/projects/entities/workflow-transition.entity.js';
import { CustomField, CustomFieldType } from '../src/modules/projects/entities/custom-field.entity.js';
import { Label } from '../src/modules/projects/entities/label.entity.js';
import { TaskLabel } from '../src/modules/projects/entities/task-label.entity.js';
import { Sprint, SprintStatus } from '../src/modules/sprints/entities/sprint.entity.js';
import { Task } from '../src/modules/tasks/entities/task.entity.js';
import { CustomFieldValue } from '../src/modules/tasks/entities/custom-field-value.entity.js';

describe('P1 Group 2 — Core Business Logic (Sprints, WIP, Hierarchy, Atomic Keys & Project Config E2E)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let configService: ConfigService;

  const runId = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  let owner: User;
  let ownerToken: string;
  let wsId: string;

  const signToken = (user: User): string => {
    const secret =
      configService.get<string>('jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET ||
      'tasko_dev_access_secret_only';
    return jwtService.sign({ sub: user.id, email: user.email }, { secret, expiresIn: '1h' });
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = moduleFixture.get(DataSource);
    jwtService = moduleFixture.get(JwtService);
    configService = moduleFixture.get(ConfigService);

    const userRepo = dataSource.getRepository(User);
    owner = await userRepo.save(
      userRepo.create({
        email: `p1g2-owner-${runId}@tasko.test`,
        full_name: `P1G2 Owner ${runId}`,
        password_hash: null,
        is_active: true,
      }),
    );
    createdUserIds.push(owner.id);
    ownerToken = signToken(owner);

    const wsRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: `P1G2 WS ${runId}`, slug: `p1g2-ws-${runId}` })
      .expect(201);
    wsId = wsRes.body.data.id;
    createdWorkspaceIds.push(wsId);
  }, 30000);

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      if (createdWorkspaceIds.length > 0) {
        const projects = await dataSource.getRepository(Project).find({
          where: { workspace_id: In(createdWorkspaceIds) },
          select: { id: true },
          withDeleted: true,
        });
        const projectIds = projects.map((p) => p.id);

        if (projectIds.length > 0) {
          const tasks = await dataSource.getRepository(Task).find({
            where: { project_id: In(projectIds) },
            select: { id: true },
            withDeleted: true,
          });
          const taskIds = tasks.map((t) => t.id);
          if (taskIds.length > 0) {
            await dataSource.getRepository(TaskLabel).delete({ taskId: In(taskIds) });
            await dataSource.getRepository(CustomFieldValue).delete({ taskId: In(taskIds) });
          }
          await dataSource.getRepository(Task).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Label).delete({ projectId: In(projectIds) });
          await dataSource.getRepository(CustomField).delete({ projectId: In(projectIds) });
          await dataSource.getRepository(Sprint).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(ProjectMember).delete({ project_id: In(projectIds) });
          const workflows = await dataSource.getRepository(Workflow).find({
            where: { projectId: In(projectIds) },
            select: { id: true },
          });
          if (workflows.length > 0) {
            await dataSource
              .getRepository(WorkflowTransition)
              .delete({ workflowId: In(workflows.map((w) => w.id)) });
          }
          await dataSource.getRepository(WorkType).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Workflow).delete({ projectId: In(projectIds) });
          await dataSource.getRepository(Status).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Project).delete({ id: In(projectIds) });
        }

        await dataSource
          .getRepository(WorkspaceMember)
          .delete({ workspace_id: In(createdWorkspaceIds) });
        await dataSource.getRepository(Workspace).delete({ id: In(createdWorkspaceIds) });
      }

      if (createdUserIds.length > 0) {
        await dataSource.getRepository(User).delete({ id: In(createdUserIds) });
      }
    }

    if (app) {
      await app.close();
    }
  }, 30000);

  it('1. Sprint state machine & concurrency: chặn PATCH status, 2 startSprint đồng thời chỉ 1 thành công, hoàn thành chuyển bulk và bảo vệ lịch sử', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Scrum Concurrency',
        key: 'SCRM1',
        workspaceId: wsId,
        methodology: ProjectMethodology.SCRUM,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: projectId },
      order: { position: 'ASC' },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;
    const doneStatus = statuses.find((s) => s.category === StatusCategory.DONE)!;

    // Tạo 2 Sprint PLANNED
    const s1 = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Sprint A' })
        .expect(201)
    ).body.data;
    const s2 = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Sprint B' })
        .expect(201)
    ).body.data;

    // Chặn sửa status trực tiếp qua PATCH (forbidNonWhitelisted)
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/sprints/${s1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: SprintStatus.ACTIVE })
      .expect(400);

    // Tạo 2 task cho Sprint A (1 done, 1 todo) và 1 task cho Sprint B
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'A Done', sprintId: s1.id, statusId: doneStatus.id, storyPoints: 5 })
      .expect(201);
    const todoTaskA = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'A Todo', sprintId: s1.id, statusId: todoStatus.id, storyPoints: 3 })
        .expect(201)
    ).body.data;
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'B Todo', sprintId: s2.id, statusId: todoStatus.id, storyPoints: 2 })
      .expect(201);

    // Kiểm tra SQL GROUP BY aggregation ở GET /sprints
    const listBefore = (
      await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/sprints`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200)
    ).body.data;
    const statsA = listBefore.find((x: any) => x.id === s1.id);
    expect(statsA).toMatchObject({
      taskCount: 2,
      completedTaskCount: 1,
      totalPoints: 8,
      completedPoints: 5,
    });

    // Bắn 2 request startSprint ĐỒNG THỜI -> chỉ duy nhất 1 thành công (201) và 1 thất bại (400)
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints/${s1.id}/start`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ startDate: '2026-06-01', endDate: '2026-06-15' }),
      request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints/${s2.id}/start`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ startDate: '2026-06-01', endDate: '2026-06-15' }),
    ]);
    const codes = [r1.status, r2.status].sort((a, b) => a - b);
    expect(codes).toEqual([201, 400]);

    const activeSprintId = r1.status === 201 ? s1.id : s2.id;
    const plannedSprintId = r1.status === 201 ? s2.id : s1.id;

    // Không được xóa Sprint đang ACTIVE
    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/sprints/${activeSprintId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);

    // Không được complete Sprint PLANNED
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${plannedSprintId}/complete`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(400);

    // Không được complete vào chính nó
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${activeSprintId}/complete`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ targetSprintId: activeSprintId })
      .expect(400);

    // Complete ACTIVE sprint và chuyển task chưa xong sang plannedSprintId
    const compRes = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints/${activeSprintId}/complete`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ targetSprintId: plannedSprintId })
        .expect(201)
    ).body.data;
    expect(compRes.sprint.status).toBe(SprintStatus.COMPLETED);
    if (activeSprintId === s1.id) {
      const movedTask = await dataSource.getRepository(Task).findOneByOrFail({ id: todoTaskA.id });
      expect(movedTask.sprint_id).toBe(plannedSprintId);
    }

    // Không được xóa hoặc start lại Sprint COMPLETED; không được gán task vào Sprint COMPLETED
    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/sprints/${activeSprintId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${activeSprintId}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ startDate: '2026-07-01', endDate: '2026-07-15' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Into Completed Sprint', sprintId: activeSprintId })
      .expect(400);
  });

  it('2. Tasks: sinh task_key nguyên tử khi tạo song song, rollback Transaction khi labelIds sai, completedAt, WIP Limit & Hierarchy', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Scrumban Core',
        key: 'SBN2',
        workspaceId: wsId,
        methodology: ProjectMethodology.SCRUMBAN,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: projectId },
      order: { position: 'ASC' },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;
    const inProgStatus = statuses.find((s) => s.category === StatusCategory.IN_PROGRESS)!;
    const doneStatus = statuses.find((s) => s.category === StatusCategory.DONE)!;

    const workTypes = await dataSource.getRepository(WorkType).find({
      where: { project_id: projectId },
    });
    const moduleType = workTypes.find((wt) => wt.isModule)!;
    const taskType = workTypes.find((wt) => !wt.isModule)!;

    // 2a. Bắn 5 request createTask đồng thời -> 5 task_key tuần tự duy nhất
    const concurrentRes = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        request(app.getHttpServer())
          .post(`/api/v1/projects/${projectId}/tasks`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ title: `Concurrent Task ${i}`, statusId: todoStatus.id, typeId: taskType.id })
          .expect(201),
      ),
    );
    const keys = concurrentRes.map((r) => r.body.data.taskKey);
    expect(new Set(keys).size).toBe(5);
    expect(keys.every((k: string) => /^SBN2-[1-5]$/.test(k))).toBe(true);

    // 2b. Rollback Transaction khi labelIds không thuộc dự án
    const beforeCount = await dataSource.getRepository(Task).count({ where: { project_id: projectId } });
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Should Rollback',
        statusId: todoStatus.id,
        labelIds: ['00000000-0000-0000-0000-000000000099'],
      })
      .expect(400);
    const afterCount = await dataSource.getRepository(Task).count({ where: { project_id: projectId } });
    expect(afterCount).toBe(beforeCount);

    // 2c. completedAt cập nhật khi vào DONE và reset null khi rời DONE
    const sampleTaskId = concurrentRes[0].body.data.id;
    const movedDone = (
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectId}/tasks/${sampleTaskId}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ toStatusId: doneStatus.id })
        .expect(200)
    ).body.data;
    expect(movedDone.completedAt).toBeTruthy();

    const movedBack = (
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectId}/tasks/${sampleTaskId}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ toStatusId: todoStatus.id })
        .expect(200)
    ).body.data;
    expect(movedBack.completedAt).toBeNull();

    // 2d. WIP Limit = 1 trên cột In Progress: loại trừ Module và Subtask, chặn task thường thứ 2
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/statuses/${inProgStatus.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ wipLimit: 1 })
      .expect(200);

    const modTask = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Module Auth', typeId: moduleType.id, statusId: inProgStatus.id })
        .expect(201)
    ).body.data;

    // Tạo 1 task thường gắn vào Module ở cột In Progress (vẫn cho phép vì Module không bị đếm WIP!)
    const stdTask1 = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          title: 'Std Task In WIP',
          typeId: taskType.id,
          statusId: inProgStatus.id,
          moduleId: modTask.id,
        })
        .expect(201)
    ).body.data;

    // Tạo 1 Subtask trong cột In Progress (vẫn cho phép vì Subtask không bị đếm WIP!)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Subtask In WIP',
        typeId: taskType.id,
        statusId: inProgStatus.id,
        parentTaskId: stdTask1.id,
      })
      .expect(201);

    // Task thường thứ 2 vào cột In Progress bị chặn WIP Limit (400)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Std Task Over WIP', typeId: taskType.id, statusId: inProgStatus.id })
      .expect(400);

    // 2e. Hierarchy: chặn parentTaskId trỏ tới Module, chặn biến task có subtask thành subtask, xóa Module tự gỡ module_id
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Sub Of Module', typeId: taskType.id, parentTaskId: modTask.id })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/tasks/${stdTask1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ parentTaskId: sampleTaskId })
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/tasks/${modTask.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const stdTaskAfterModDel = await dataSource.getRepository(Task).findOneByOrFail({ id: stdTask1.id });
    expect(stdTaskAfterModDel.module_id).toBeNull();

    // 2f. CustomField validation (NUMBER + isRequired)
    const cfNum = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/custom-fields`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Cost', fieldType: CustomFieldType.NUMBER, isRequired: true })
        .expect(201)
    ).body.data;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Invalid Number Field',
        statusId: todoStatus.id,
        customFields: [{ customFieldId: cfNum.id, value: 'abc' }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/tasks/${sampleTaskId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ customFields: [{ customFieldId: cfNum.id, value: '' }] })
      .expect(400);
  });

  it('3. Project Config & Kanban Transition: xóa Status có task đã xóa mềm không crash 23503, chuyển sang Kanban xóa Sprint PLANNED & giữ Sprint COMPLETED', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Kanban Transition Proj',
        key: 'KBN3',
        workspaceId: wsId,
        methodology: ProjectMethodology.SCRUM,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    // 3a. Tạo Status phụ -> tạo Task -> xóa mềm Task -> xóa Status phụ (không truyền fallbackStatusId) -> KHÔNG crash 23503!
    const extraStatus = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/statuses`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'QA Review', category: StatusCategory.IN_PROGRESS })
        .expect(201)
    ).body.data;

    const doomedTask = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Soft Deleted In QA', statusId: extraStatus.id })
        .expect(201)
    ).body.data;

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/tasks/${doomedTask.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/statuses/${extraStatus.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const softDeletedAfter = await dataSource.getRepository(Task).findOne({
      where: { id: doomedTask.id },
      withDeleted: true,
    });
    expect(softDeletedAfter).toBeDefined();
    expect(softDeletedAfter?.status_id).not.toBe(extraStatus.id);

    // 3b. WorkType: cho phép đổi màu/icon Module, chặn chọn Module làm fallback
    const workTypes = await dataSource.getRepository(WorkType).find({
      where: { project_id: projectId },
    });
    const moduleType = workTypes.find((wt) => wt.isModule)!;
    const bugType = workTypes.find((wt) => !wt.isModule && wt.name === 'Bug')!;

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/work-types/${moduleType.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ color: 'bg-teal-100 text-teal-700', icon: 'Layers' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Bug Task', typeId: bugType.id })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${projectId}/work-types/${bugType.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ fallbackWorkTypeId: moduleType.id })
      .expect(400);

    // 3c. Đồng bộ 2 chiều methodology <-> settings.method_id
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/settings`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ methodology: ProjectMethodology.KANBAN, settings: { method_id: 'scrum' } })
      .expect(400);

    // 3d. Chuyển sang Kanban: có 1 Sprint ACTIVE + 1 Sprint PLANNED (chứa task) -> bị chặn 400
    const spActive = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Active Sprint' })
        .expect(201)
    ).body.data;
    const spPlanned = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/sprints`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Planned Sprint' })
        .expect(201)
    ).body.data;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Active Task', sprintId: spActive.id })
      .expect(201);
    const plannedTask = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Planned Task', sprintId: spPlanned.id })
        .expect(201)
    ).body.data;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${spActive.id}/start`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ startDate: '2026-08-01', endDate: '2026-08-14' })
      .expect(201);

    // Bị chặn khi còn Sprint ACTIVE
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${projectId}/settings`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ methodology: ProjectMethodology.KANBAN })
      .expect(400);

    // Hoàn thành Sprint ACTIVE -> chuyển sang Kanban -> tự gỡ sprint_id & xóa Sprint PLANNED, giữ Sprint COMPLETED
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/sprints/${spActive.id}/complete`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(201);

    const switched = (
      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectId}/settings`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ methodology: ProjectMethodology.KANBAN })
        .expect(200)
    ).body.data;
    expect(switched.methodology).toBe(ProjectMethodology.KANBAN);
    expect(switched.settings.method_id).toBe('kanban');

    const remainingSprints = await dataSource.getRepository(Sprint).find({
      where: { project_id: projectId },
    });
    expect(remainingSprints.some((s) => s.id === spPlanned.id)).toBe(false);
    expect(remainingSprints.some((s) => s.id === spActive.id && s.status === SprintStatus.COMPLETED)).toBe(true);

    const plannedTaskAfter = await dataSource.getRepository(Task).findOneByOrFail({ id: plannedTask.id });
    expect(plannedTaskAfter.sprint_id).toBeNull();
  });
});
