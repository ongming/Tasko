import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { MAIL_SERVICE } from '../src/modules/mail/interfaces/mail-service.interface.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { User } from '../src/modules/auth/entities/user.entity.js';
import { Session } from '../src/modules/auth/entities/session.entity.js';
import { EmailVerification } from '../src/modules/auth/entities/email-verification.entity.js';
import { PasswordResetToken } from '../src/modules/auth/entities/password-reset-token.entity.js';
import { Workspace } from '../src/modules/workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../src/modules/workspaces/entities/workspace-member.entity.js';
import { Project, ProjectMethodology } from '../src/modules/projects/entities/project.entity.js';
import { ProjectMember } from '../src/modules/projects/entities/project-member.entity.js';
import { Status, StatusCategory } from '../src/modules/projects/entities/status.entity.js';
import { WorkType } from '../src/modules/projects/entities/work-type.entity.js';
import { Workflow } from '../src/modules/projects/entities/workflow.entity.js';
import { WorkflowTransition } from '../src/modules/projects/entities/workflow-transition.entity.js';
import { Task } from '../src/modules/tasks/entities/task.entity.js';
import { TaskComment } from '../src/modules/collaboration/entities/task-comment.entity.js';
import {
  AiAnalysis,
  AiAnalysisStatus,
  AiDocumentFileType,
} from '../src/modules/ai-document/entities/ai-analysis.entity.js';
import { Notification, NotificationType } from '../src/modules/notifications/entities/notification.entity.js';
import { Role, RoleScope } from '../src/modules/rbac/entities/role.entity.js';

describe('P1 Group 3 — AI Document, Auth/Users, Notifications & Collaboration (E2E)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let configService: ConfigService;
  let authService: AuthService;
  let notificationsService: NotificationsService;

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
    })
      .overrideProvider(MAIL_SERVICE)
      .useValue({
        sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
        sendPasswordResetOtpEmail: vi.fn().mockResolvedValue(undefined),
        sendTaskAssignedEmail: vi.fn().mockResolvedValue({ sent: true }),
        sendDueSoonDigestEmail: vi.fn().mockResolvedValue({ sent: true }),
      })
      .compile();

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
    authService = moduleFixture.get(AuthService);
    notificationsService = moduleFixture.get(NotificationsService);

    const userRepo = dataSource.getRepository(User);
    const ownerPassHash = await bcrypt.hash('OwnerPass123!', 10);
    owner = await userRepo.save(
      userRepo.create({
        email: `p1g3-owner-${runId}@tasko.test`,
        full_name: `P1G3 Owner ${runId}`,
        password_hash: ownerPassHash,
        is_active: true,
      }),
    );
    createdUserIds.push(owner.id);

    member = await userRepo.save(
      userRepo.create({
        email: `p1g3-member-${runId}@tasko.test`,
        full_name: `P1G3 Member ${runId}`,
        password_hash: null,
        is_active: true,
      }),
    );
    createdUserIds.push(member.id);

    ownerToken = signToken(owner);
    memberToken = signToken(member);

    wsSlug = `p1g3-ws-${runId}`;
    const wsRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: `P1G3 WS ${runId}`, slug: wsSlug })
      .expect(201);
    wsId = wsRes.body.data.id;
    createdWorkspaceIds.push(wsId);

    const wsMemberRole = await dataSource.getRepository(Role).findOneByOrFail({
      name: 'MEMBER',
      scope: RoleScope.WORKSPACE,
    });
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: member.email, roleId: wsMemberRole.id })
      .expect(201);
  }, 30000);

  afterAll(async () => {
    if (dataSource && dataSource.isInitialized) {
      if (createdUserIds.length > 0) {
        await dataSource.getRepository(Notification).delete({ userId: In(createdUserIds) });
        await dataSource.getRepository(Session).delete({ user_id: In(createdUserIds) });
        await dataSource.getRepository(EmailVerification).delete({ user_id: In(createdUserIds) });
        await dataSource.getRepository(PasswordResetToken).delete({ user_id: In(createdUserIds) });
      }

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
            await dataSource.getRepository(TaskComment).delete({ task_id: In(taskIds) });
          }
          await dataSource.getRepository(AiAnalysis).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Task).delete({ project_id: In(projectIds) });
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

  it('1. AI Document: khóa pessimistic_write chống double-confirm song song, cấp task_sequence nguyên tử, chặn re-analyze khi APPLIED & tạo thông báo Assignee', async () => {
    const projRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'AI Concurrency Proj',
        key: 'AIG3',
        workspaceId: wsId,
        methodology: ProjectMethodology.KANBAN,
      })
      .expect(201);
    const projectId = projRes.body.data.id;

    const projMemberRole = await dataSource.getRepository(Role).findOneByOrFail({
      name: 'MEMBER',
      scope: RoleScope.PROJECT,
    });
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: member.id, roleId: projMemberRole.id })
      .expect(201);

    const taskWorkType = await dataSource.getRepository(WorkType).findOneByOrFail({
      project_id: projectId,
      isModule: false,
    });

    const aiRepo = dataSource.getRepository(AiAnalysis);
    const analysis = await aiRepo.save(
      aiRepo.create({
        project_id: projectId,
        user_id: owner.id,
        file_name: 'Đặc tả AI.txt',
        file_type: AiDocumentFileType.TXT,
        file_size: 256,
        extracted_text: 'Nội dung kiểm thử AI document.',
        status: AiAnalysisStatus.COMPLETED,
        applied_task_count: 0,
        suggested_tasks: [
          {
            tempId: 'tmp-1',
            selected: true,
            title: 'AI Task 1',
            description: 'Giao cho member',
            priority: 'HIGH',
            storyPoints: 5,
            estimatedHours: 8,
            assigneeId: member.id,
            workTypeId: taskWorkType.id,
            sprintId: null,
            startDate: null,
            dueDate: null,
          },
          {
            tempId: 'tmp-2',
            selected: true,
            title: 'AI Task 2',
            description: 'Không có assignee',
            priority: 'MEDIUM',
            storyPoints: 3,
            estimatedHours: 4,
            assigneeId: null,
            workTypeId: taskWorkType.id,
            sprintId: null,
            startDate: null,
            dueDate: null,
          },
        ],
      }),
    );

    // Bắn 2 request confirm ĐỒNG THỜI -> đúng 1 request 201 và 1 request 409 Conflict
    const [c1, c2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/ai-document/${analysis.id}/confirm`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({}),
      request(app.getHttpServer())
        .post(`/api/v1/projects/${projectId}/ai-document/${analysis.id}/confirm`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({}),
    ]);

    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const createdTasks = await dataSource.getRepository(Task).find({
      where: { project_id: projectId },
      order: { task_key: 'ASC' },
    });
    expect(createdTasks).toHaveLength(2);
    expect(createdTasks.map((t) => t.task_key)).toEqual(['AIG3-1', 'AIG3-2']);

    // Chặn re-analyze khi bản phân tích đã APPLIED
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${projectId}/ai-document/${analysis.id}/analyze`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
      .expect(400);

    // Đợi fire-and-forget notification hoàn tất rồi xác minh member nhận thông báo ASSIGNED
    await new Promise((resolve) => setTimeout(resolve, 150));
    const memberNotifs = await dataSource.getRepository(Notification).find({
      where: { userId: member.id, type: NotificationType.ASSIGNED },
    });
    expect(memberNotifs.length).toBeGreaterThanOrEqual(1);
    expect(memberNotifs[0].data).toMatchObject({
      workspaceSlug: wsSlug,
      projectKey: 'AIG3',
    });
  });

  it('2. Auth & Users: chuẩn hóa email hoa/thường, chống enumeration resendVerification, đổi mật khẩu thu hồi toàn bộ sessions & Cron dọn token hết hạn', async () => {
    // 2a. Đăng nhập bằng email viết hoa + khoảng trắng vẫn thành công
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: `  ${owner.email.toUpperCase()}  `,
        password: 'OwnerPass123!',
      })
      .expect(200);

    const setCookies = loginRes.headers['set-cookie'];
    const rawCookieHeader = Array.isArray(setCookies) ? setCookies.join('; ') : String(setCookies || '');
    expect(rawCookieHeader).toContain('refreshToken=');

    // 2b. resendVerificationEmail trả về thông điệp trung tính 200 cho cả email đã kích hoạt lẫn không tồn tại
    const activeRes = await request(app.getHttpServer())
      .post('/api/v1/auth/resend-verification')
      .send({ email: owner.email.toUpperCase() })
      .expect(200);
    const ghostRes = await request(app.getHttpServer())
      .post('/api/v1/auth/resend-verification')
      .send({ email: `ghost-${runId}@tasko.test` })
      .expect(200);
    expect(activeRes.body.data.message).toBe(ghostRes.body.data.message);

    // 2c. Đổi mật khẩu -> thu hồi toàn bộ phiên cũ -> refresh bằng cookie cũ phải bị 401
    await request(app.getHttpServer())
      .patch('/api/v1/users/me/password')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        currentPassword: 'OwnerPass123!',
        newPassword: 'NewOwnerPass456!',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', rawCookieHeader)
      .expect(401);

    // 2d. User-bound OTP hash: 2 user cùng OTP 6 số 654321 không xung đột và verifyOtp nhận diện đúng
    const prtRepo = dataSource.getRepository(PasswordResetToken);
    const futureExpiry = new Date(Date.now() + 10 * 60 * 1000);
    const otpA = createHash('sha256').update(`${owner.id}:654321`).digest('hex');
    const otpB = createHash('sha256').update(`${member.id}:654321`).digest('hex');
    expect(otpA).not.toBe(otpB);

    await prtRepo.save([
      prtRepo.create({ user_id: owner.id, otp_hash: otpA, expires_at: futureExpiry, is_used: false }),
      prtRepo.create({ user_id: member.id, otp_hash: otpB, expires_at: futureExpiry, is_used: false }),
    ]);

    await request(app.getHttpServer())
      .post('/api/v1/auth/verify-otp')
      .send({ email: owner.email.toUpperCase(), otp: '654321' })
      .expect(200);

    // 2e. Cron cleanupExpiredAuthRecords xóa sạch bản ghi hết hạn nhưng giữ bản ghi còn hạn
    const pastExpiry = new Date(Date.now() - 60 * 60 * 1000);
    const expiredSess = await dataSource.getRepository(Session).save(
      dataSource.getRepository(Session).create({
        user_id: owner.id,
        refresh_token_hash: `expired-hash-${runId}`,
        expires_at: pastExpiry,
      }),
    );
    const expiredEv = await dataSource.getRepository(EmailVerification).save(
      dataSource.getRepository(EmailVerification).create({
        user_id: owner.id,
        token_hash: `expired-ev-${runId}`,
        expires_at: pastExpiry,
      }),
    );

    const cleanupRes = await authService.cleanupExpiredAuthRecords();
    expect(cleanupRes.deletedSessions).toBeGreaterThanOrEqual(1);
    expect(cleanupRes.deletedEmailVerifications).toBeGreaterThanOrEqual(1);

    expect(await dataSource.getRepository(Session).findOneBy({ id: expiredSess.id })).toBeNull();
    expect(await dataSource.getRepository(EmailVerification).findOneBy({ id: expiredEv.id })).toBeNull();
  });

  it('3. Notifications & Collaboration: STATUS_CHANGED & COMMENTED đủ workspaceSlug/projectKey, Cron nhắc hạn bỏ qua dự án đã xóa mềm', async () => {
    const activeProjRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Notif Nav Proj',
        key: 'NAV3',
        workspaceId: wsId,
      })
      .expect(201);
    const activeProjId = activeProjRes.body.data.id;

    const projMemberRole = await dataSource.getRepository(Role).findOneByOrFail({
      name: 'MEMBER',
      scope: RoleScope.PROJECT,
    });
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${activeProjId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: member.id, roleId: projMemberRole.id })
      .expect(201);

    const statuses = await dataSource.getRepository(Status).find({
      where: { project_id: activeProjId },
    });
    const todoStatus = statuses.find((s) => s.category === StatusCategory.TODO)!;
    const doneStatus = statuses.find((s) => s.category === StatusCategory.DONE)!;

    // Owner tạo task -> Member bình luận & chuyển task sang DONE -> Owner nhận đủ workspaceSlug + projectKey
    const createdTask = (
      await request(app.getHttpServer())
        .post(`/api/v1/projects/${activeProjId}/tasks`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Task for Notif Check', statusId: todoStatus.id, assigneeId: member.id })
        .expect(201)
    ).body.data;

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${activeProjId}/tasks/${createdTask.id}/comments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ content: 'Bình luận kiểm tra điều hướng chuông thông báo' })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${activeProjId}/tasks/${createdTask.id}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ toStatusId: doneStatus.id })
      .expect(200);

    await new Promise((resolve) => setTimeout(resolve, 150));

    const ownerNotifs = await dataSource.getRepository(Notification).find({
      where: { userId: owner.id },
    });
    const commentedNotif = ownerNotifs.find(
      (n) => n.type === NotificationType.COMMENTED && n.data?.taskId === createdTask.id,
    );
    const statusNotif = ownerNotifs.find(
      (n) => n.type === NotificationType.STATUS_CHANGED && n.data?.taskId === createdTask.id,
    );

    expect(commentedNotif?.data).toMatchObject({
      workspaceSlug: wsSlug,
      projectKey: 'NAV3',
      taskId: createdTask.id,
    });
    expect(statusNotif?.data).toMatchObject({
      workspaceSlug: wsSlug,
      projectKey: 'NAV3',
      taskId: createdTask.id,
    });

    // Dự án đã xóa mềm có task quá hạn -> Cron nhắc hạn KHÔNG được đếm hay thông báo
    const deletedProjRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Soft Deleted Proj',
        key: 'DEL3',
        workspaceId: wsId,
      })
      .expect(201);
    const deletedProjId = deletedProjRes.body.data.id;

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${deletedProjId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Overdue In Deleted Project',
        assigneeId: owner.id,
        dueDate: yesterday,
      })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${deletedProjId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    const cronRes = await notificationsService.checkAndNotifyDueSoonTasks({ userId: owner.id });
    expect(cronRes.checkedCount).toBe(0);
    expect(cronRes.notifiedCount).toBe(0);
  });
});
