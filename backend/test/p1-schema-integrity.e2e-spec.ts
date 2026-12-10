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
import { PasswordResetToken } from '../src/modules/auth/entities/password-reset-token.entity.js';
import { Workspace } from '../src/modules/workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../src/modules/workspaces/entities/workspace-member.entity.js';
import { Project } from '../src/modules/projects/entities/project.entity.js';
import { ProjectMember } from '../src/modules/projects/entities/project-member.entity.js';
import { Status, StatusCategory } from '../src/modules/projects/entities/status.entity.js';
import { WorkType } from '../src/modules/projects/entities/work-type.entity.js';
import { Workflow } from '../src/modules/projects/entities/workflow.entity.js';
import { WorkflowTransition } from '../src/modules/projects/entities/workflow-transition.entity.js';
import { Sprint, SprintStatus } from '../src/modules/sprints/entities/sprint.entity.js';
import { Task } from '../src/modules/tasks/entities/task.entity.js';

describe('P1 Group 1 — PostgreSQL Schema Hardening & Constraints (E2E)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let configService: ConfigService;

  const runId = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  let userA: User;
  let userB: User;
  let userAToken: string;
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
    userA = await userRepo.save(
      userRepo.create({
        email: `p1-a-${runId}@tasko.test`,
        full_name: `P1 User A ${runId}`,
        password_hash: null, // Kiểm chứng password_hash cho phép NULL (Google OAuth)
        is_active: true,
      }),
    );
    createdUserIds.push(userA.id);

    userB = await userRepo.save(
      userRepo.create({
        email: `p1-b-${runId}@tasko.test`,
        full_name: `P1 User B ${runId}`,
        password_hash: null,
        is_active: true,
      }),
    );
    createdUserIds.push(userB.id);

    userAToken = signToken(userA);

    const wsRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: `P1 WS ${runId}`, slug: `p1-ws-${runId}` })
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
          await dataSource.getRepository(Task).delete({ project_id: In(projectIds) });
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
        await dataSource
          .getRepository(PasswordResetToken)
          .delete({ user_id: In(createdUserIds) });
        await dataSource.getRepository(User).delete({ id: In(createdUserIds) });
      }
    }

    if (app) {
      await app.close();
    }
  }, 30000);

  it('1. Xóa mềm dự án rồi tạo lại cùng mã key trong cùng Workspace thành công (uq_projects_ws_key_active)', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Reuse Key V1', key: 'REUSE', workspaceId: wsId })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${first.body.data.id}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    // Trước P1, lệnh này crash 23505 (HTTP 500); nay phải tạo thành công 201!
    const second = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Reuse Key V2', key: 'REUSE', workspaceId: wsId })
      .expect(201);
    expect(second.body.data.id).not.toBe(first.body.data.id);

    // Nhưng tạo trùng key khi bản V2 vẫn đang active thì vẫn bị chặn 409
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Reuse Key Dup', key: 'REUSE', workspaceId: wsId })
      .expect(409);
  });

  it('2. Khóa ở tầng PostgreSQL tối đa 1 Sprint ACTIVE mỗi dự án (uq_sprints_one_active_per_project)', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Sprint Constraint Proj', key: 'SPRC', workspaceId: wsId, methodology: 'SCRUM' })
      .expect(201);
    const projectId = projRes.body.data.id;

    const sprintRepo = dataSource.getRepository(Sprint);
    await sprintRepo.save(
      sprintRepo.create({
        project_id: projectId,
        name: 'Active Sprint 1',
        status: SprintStatus.ACTIVE,
        position: 1000,
      }),
    );

    await expect(
      sprintRepo.save(
        sprintRepo.create({
          project_id: projectId,
          name: 'Active Sprint 2 (Race)',
          status: SprintStatus.ACTIVE,
          position: 2000,
        }),
      ),
    ).rejects.toThrow();
  });

  it('3. Bỏ UNIQUE trên password_reset_tokens.otp_hash: 2 user trùng mã OTP không bị crash 23505', async () => {
    const tokenRepo = dataSource.getRepository(PasswordResetToken);
    const sharedHash = `shared-otp-hash-${runId}`;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const rowA = await tokenRepo.save(
      tokenRepo.create({
        user_id: userA.id,
        otp_hash: sharedHash,
        expires_at: expiresAt,
        is_used: false,
      }),
    );
    const rowB = await tokenRepo.save(
      tokenRepo.create({
        user_id: userB.id,
        otp_hash: sharedHash,
        expires_at: expiresAt,
        is_used: false,
      }),
    );
    expect(rowA.id).not.toBe(rowB.id);
  });

  it('4. users: email không phân biệt hoa/thường (uq_users_email_lower) và password_hash bị ẩn mặc định (select: false)', async () => {
    const userRepo = dataSource.getRepository(User);

    // Ẩn mặc định password_hash khi query thông thường
    const fetched = await userRepo.findOne({ where: { id: userA.id } });
    expect(fetched).toBeDefined();
    expect(fetched?.password_hash).toBeUndefined();
    expect(fetched?.updated_at).toBeInstanceOf(Date);

    // Không cho chèn email trùng chỉ khác chữ hoa/thường
    await expect(
      userRepo.save(
        userRepo.create({
          email: `P1-A-${runId}@TASKO.TEST`,
          full_name: 'Duplicate Case Email',
          password_hash: null,
          is_active: true,
        }),
      ),
    ).rejects.toThrow();
  });

  it('5. tasks & statuses: hỗ trợ estimated_hours >= 1000 (NUMERIC 8,2) và thực thi CHECK constraints ở PostgreSQL', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Check Constraint Proj', key: 'CHKP', workspaceId: wsId })
      .expect(201);
    const projectId = projRes.body.data.id;

    const statusRepo = dataSource.getRepository(Status);
    const todoStatus = await statusRepo.findOneOrFail({
      where: { project_id: projectId, category: StatusCategory.TODO },
    });

    const taskRepo = dataSource.getRepository(Task);
    const bigTask = await taskRepo.save(
      taskRepo.create({
        project_id: projectId,
        task_key: 'CHKP-1',
        title: 'Large Estimate Task',
        status_id: todoStatus.id,
        estimated_hours: 1500.5,
        story_points: 13,
      }),
    );
    expect(Number(bigTask.estimated_hours)).toBe(1500.5);

    // Chặn story_points âm bằng CHECK constraint
    await expect(
      taskRepo.save(
        taskRepo.create({
          project_id: projectId,
          task_key: 'CHKP-2',
          title: 'Negative SP',
          status_id: todoStatus.id,
          story_points: -5,
        }),
      ),
    ).rejects.toThrow();

    // Chặn due_date < start_date bằng CHECK constraint
    await expect(
      taskRepo.save(
        taskRepo.create({
          project_id: projectId,
          task_key: 'CHKP-3',
          title: 'Bad Date Range',
          status_id: todoStatus.id,
          start_date: new Date('2026-12-20T00:00:00Z'),
          due_date: new Date('2026-12-10T00:00:00Z'),
        }),
      ),
    ).rejects.toThrow();

    // Chặn wip_limit < 1 bằng CHECK constraint
    await expect(
      statusRepo.save(
        statusRepo.create({
          project_id: projectId,
          name: 'Invalid WIP',
          category: StatusCategory.IN_PROGRESS,
          wipLimit: 0,
        }),
      ),
    ).rejects.toThrow();
  });

  it('6. Xác minh bảng migrations đã ghi nhận P1SchemaHardening và đã gỡ 3 index trùng lặp', async () => {
    const applied = await dataSource.query(
      `SELECT name FROM migrations WHERE name = 'P1SchemaHardening1765350000000'`,
    );
    expect(applied).toHaveLength(1);

    const dupIndexes = await dataSource.query(`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN ('idx_workspace_members_workspace_id', 'idx_task_labels_task')
    `);
    expect(dupIndexes).toHaveLength(0);

    const requiredIndexes = await dataSource.query(`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'uq_projects_ws_key_active',
          'uq_sprints_one_active_per_project',
          'uq_users_email_lower',
          'uq_labels_project_name_lower',
          'uq_custom_fields_project_name_lower',
          'idx_tasks_project_status_active',
          'idx_tasks_assignee_active',
          'idx_tasks_due_date_active',
          'idx_notifications_user_created',
          'idx_password_reset_tokens_user_used'
        )
    `);
    expect(requiredIndexes).toHaveLength(10);
  });
});
