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
import { Role, RoleScope } from '../src/modules/rbac/entities/role.entity.js';
import { Workspace } from '../src/modules/workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../src/modules/workspaces/entities/workspace-member.entity.js';
import { Project, ProjectMethodology } from '../src/modules/projects/entities/project.entity.js';
import { ProjectMember } from '../src/modules/projects/entities/project-member.entity.js';
import { Status, StatusCategory } from '../src/modules/projects/entities/status.entity.js';
import { WorkType } from '../src/modules/projects/entities/work-type.entity.js';
import { Sprint } from '../src/modules/sprints/entities/sprint.entity.js';
import { Task } from '../src/modules/tasks/entities/task.entity.js';

describe('P2 Group 1 & 2 — Overview API, Backlog/Module Filters & Position Rebalance E2E', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let configService: ConfigService;

  const runId = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  let owner: User;
  let member: User;
  let ownerToken: string;
  let memberToken: string;
  let wsId: string;
  let wsSlug: string;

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
        email: `p2-owner-${runId}@tasko.test`,
        full_name: `P2 Owner ${runId}`,
        password_hash: null,
        is_active: true,
      }),
    );
    member = await userRepo.save(
      userRepo.create({
        email: `p2-member-${runId}@tasko.test`,
        full_name: `P2 Member ${runId}`,
        password_hash: null,
        is_active: true,
      }),
    );
    createdUserIds.push(owner.id, member.id);
    ownerToken = signToken(owner);
    memberToken = signToken(member);

    wsSlug = `p2-ws-${runId}`;
    const wsRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: `P2 Workspace ${runId}`, slug: wsSlug })
      .expect(201);

    wsId = wsRes.body.data.id;
    createdWorkspaceIds.push(wsId);

    const wsMemberRole = await dataSource.getRepository(Role).findOneOrFail({
      where: { name: 'MEMBER', scope: RoleScope.WORKSPACE },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: member.email, roleId: wsMemberRole.id })
      .expect(201);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (createdWorkspaceIds.length > 0) {
        const projects = await dataSource.getRepository(Project).find({
          where: { workspace_id: In(createdWorkspaceIds) },
          withDeleted: true,
        });
        const projectIds = projects.map((p) => p.id);
        if (projectIds.length > 0) {
          await dataSource.getRepository(Task).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Sprint).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(ProjectMember).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Status).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(WorkType).delete({ project_id: In(projectIds) });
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
    await app?.close();
  });

  it('1. GET /workspaces/:wsId/overview tách Scrumban/Scrum/Kanban, cô lập Private Project, tính velocity theo completed_at và phân tách Hôm nay vs Sắp tới', async () => {
    const createProject = async (name: string, key: string, methodology: ProjectMethodology) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ workspaceId: wsId, name, key, methodology })
        .expect(201);
      return res.body.data;
    };

    const scrumProj = await createProject('P2 Scrum', 'P2SC', ProjectMethodology.SCRUM);
    const scrumbanProj = await createProject('P2 Scrumban', 'P2SB', ProjectMethodology.SCRUMBAN);
    const privateKanban = await createProject('P2 Private Kanban', 'P2KB', ProjectMethodology.KANBAN);

    // Chỉ thêm member vào Scrum project (không thêm vào Scrumban & Private Kanban)
    const projMemberRole = await dataSource.getRepository(Role).findOneOrFail({
      where: { name: 'MEMBER', scope: RoleScope.PROJECT },
    });
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: member.id, roleId: projMemberRole.id })
      .expect(201);

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: scrumProj.id },
      order: { position: 'ASC' },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;
    const doneStatus = statuses.find((s) => s.category === StatusCategory.DONE)!;

    // Tạo ngày theo UTC+7 (offset = +420) khớp query
    const shiftToVnKey = (offsetDays: number) => {
      const shifted = new Date(Date.now() + 420 * 60_000 + offsetDays * 86_400_000);
      const y = shifted.getUTCFullYear();
      const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
      const d = String(shifted.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    };
    const todayKey = shiftToVnKey(0);
    const yesterdayKey = shiftToVnKey(-1);
    const nextMonthKey = shiftToVnKey(30);

    // 1 task hạn hôm nay, 1 task quá hạn, 1 task không đặt hạn (upcoming), 1 task đã DONE từ 10 ngày trước nhưng vừa bị sửa title
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Task due today',
        statusId: todoStatus.id,
        assigneeId: owner.id,
        dueDate: `${todayKey}T00:00:00.000Z`,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Task overdue',
        statusId: todoStatus.id,
        assigneeId: owner.id,
        dueDate: `${yesterdayKey}T00:00:00.000Z`,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Task future upcoming',
        statusId: todoStatus.id,
        assigneeId: owner.id,
        dueDate: `${nextMonthKey}T00:00:00.000Z`,
      })
      .expect(201);

    const oldDoneRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Old completed task',
        statusId: doneStatus.id,
        assigneeId: owner.id,
      })
      .expect(201);

    const todayDoneRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${scrumProj.id}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Today completed task',
        statusId: doneStatus.id,
        assigneeId: owner.id,
      })
      .expect(201);

    // Lùi completed_at của oldDone về 10 ngày trước, sau đó PATCH title hôm nay -> không được nhảy vào velocity 5 ngày!
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000);
    await dataSource
      .getRepository(Task)
      .update({ id: oldDoneRes.body.data.id }, { completed_at: tenDaysAgo });

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${scrumProj.id}/tasks/${oldDoneRes.body.data.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Old completed task (edited today)' })
      .expect(200);

    expect(todayDoneRes.body.data.id).toBeTruthy();

    // Owner xem Overview -> thấy đủ 3 loại dự án tách riêng
    const ownerOvRes = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${wsId}/overview?tzOffsetMinutes=420`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const ov = ownerOvRes.body.data;
    expect(ov.stats.activeProjects.count).toBe(3);
    expect(ov.stats.activeProjects.scrumCount).toBe(1);
    expect(ov.stats.activeProjects.scrumbanCount).toBe(1);
    expect(ov.stats.activeProjects.kanbanCount).toBe(1);
    expect(ov.stats.activeProjects.detail).toBe('1 Scrum · 1 Scrumban · 1 Kanban');

    // Phân loại myTasks chuẩn: 1 today, 1 overdue, 1 upcoming, 2 completed
    const byCategory = (cat: string) => ov.myTasks.filter((t: any) => t.category === cat);
    expect(byCategory('today').map((t: any) => t.title)).toEqual(['Task due today']);
    expect(byCategory('overdue').map((t: any) => t.title)).toEqual(['Task overdue']);
    expect(byCategory('upcoming').map((t: any) => t.title)).toEqual(['Task future upcoming']);
    expect(byCategory('completed')).toHaveLength(2);
    expect(ov.stats.tasksToday.dueTodayCount).toBe(1);
    expect(ov.stats.tasksToday.overdueCount).toBe(1);

    // Velocity 5 ngày chỉ đếm đúng 1 task completed hôm nay (bỏ qua oldDone dù vừa sửa title)
    const todayVel = ov.velocity.find((v: any) => v.isToday);
    expect(todayVel?.tasks).toBe(1);
    const totalVel = ov.velocity.reduce((s: number, v: any) => s + v.tasks, 0);
    expect(totalVel).toBe(1);

    // Workspace MEMBER chỉ thấy duy nhất 1 dự án (P2 Scrum), KHÔNG thấy Scrumban hay Private Kanban
    const memberOvRes = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${wsSlug}/overview?tzOffsetMinutes=420`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    const memberOv = memberOvRes.body.data;
    expect(memberOv.projects.map((p: any) => p.id)).toEqual([scrumProj.id]);
    expect(memberOv.stats.activeProjects.count).toBe(1);
    expect(memberOv.projects.some((p: any) => p.id === privateKanban.id)).toBe(false);
    expect(memberOv.projects.some((p: any) => p.id === scrumbanProj.id)).toBe(false);
  });

  it('2. GET /projects/:id/tasks với isBacklog=true & excludeModules=true loại đúng Module, Subtask và DONE', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        workspaceId: wsId,
        name: 'P2 Filter Project',
        key: 'P2FL',
        methodology: ProjectMethodology.SCRUM,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: projectId },
    });
    const workTypes = await dataSource.getRepository(WorkType).find({
      where: { project_id: projectId },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;
    const doneStatus = statuses.find((s) => s.category === StatusCategory.DONE)!;
    let moduleType = workTypes.find((w) => w.isModule);
    if (!moduleType) {
      moduleType = await dataSource.getRepository(WorkType).save(
        dataSource.getRepository(WorkType).create({
          project_id: projectId,
          name: 'Module',
          icon: 'Layers',
          color: '#8b5cf6',
          isModule: true,
        }),
      );
    }

    const modRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Core Module', typeId: moduleType.id, statusId: todoStatus.id })
      .expect(201);

    const openTaskRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Open Backlog Item',
        statusId: todoStatus.id,
        moduleId: modRes.body.data.id,
      })
      .expect(201);

    // Subtask (không được xuất hiện ở isBacklog)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Subtask Item',
        statusId: todoStatus.id,
        parentTaskId: openTaskRes.body.data.id,
      })
      .expect(201);

    // DONE task (không được xuất hiện ở isBacklog)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ title: 'Done Item', statusId: doneStatus.id })
      .expect(201);

    const backlogRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks?isBacklog=true`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const backlogItems = backlogRes.body.data.data ?? backlogRes.body.data;
    expect(backlogItems.map((t: any) => t.title)).toEqual(['Open Backlog Item']);

    const noModRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${projectId}/tasks?excludeModules=true`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const noModItems = noModRes.body.data.data ?? noModRes.body.data;
    expect(noModItems.some((t: any) => t.title === 'Core Module')).toBe(false);
    expect(noModItems).toHaveLength(3);
  });

  it('3. PATCH /projects/:id/tasks/:taskId/move tự động rebalance position nguyên tử khi kéo thả lặp >12 lần làm cạn khoảng cách int4', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        workspaceId: wsId,
        name: 'P2 Rebalance Project',
        key: 'P2RB',
        methodology: ProjectMethodology.KANBAN,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: projectId },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;

    const createTask = async (title: string, position: number) => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title, statusId: todoStatus.id, position })
        .expect(201);
      return res.body.data;
    };

    const tA = await createTask('Task A', 1000);
    const tB = await createTask('Task B', 2000);
    const tC = await createTask('Task C', 3000);

    // Liên tục kéo task cuối chen vào giữa 2 task đầu bằng phép chia đôi midpoint 12 lần
    for (let i = 0; i < 12; i += 1) {
      const listRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectId}/tasks?limit=20`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const sorted = (listRes.body.data.data ?? listRes.body.data) as Array<{
        id: string;
        position: number;
      }>;
      const first = sorted[0];
      const second = sorted[1];
      const last = sorted[2];
      const midpoint = Math.round((first.position + second.position) / 2);

      await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectId}/tasks/${last.id}/move`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ statusId: todoStatus.id, position: midpoint })
        .expect(200);
    }

    // Kiểm tra sau 12 lần kéo liên tiếp vào cùng khe: không có 2 task nào trùng position và khoảng cách >= 2
    const finalTasks = await dataSource.getRepository(Task).find({
      where: { id: In([tA.id, tB.id, tC.id]) },
      order: { position: 'ASC' },
    });

    expect(finalTasks).toHaveLength(3);
    expect(finalTasks[1].position - finalTasks[0].position).toBeGreaterThanOrEqual(2);
    expect(finalTasks[2].position - finalTasks[1].position).toBeGreaterThanOrEqual(2);
    expect(new Set(finalTasks.map((t) => t.position)).size).toBe(3);
  });
});
