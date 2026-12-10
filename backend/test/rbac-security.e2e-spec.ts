import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { User } from '../src/modules/auth/entities/user.entity.js';
import { Role, RoleScope } from '../src/modules/rbac/entities/role.entity.js';
import { Workspace } from '../src/modules/workspaces/entities/workspace.entity.js';
import { ProjectMember } from '../src/modules/projects/entities/project-member.entity.js';
import { StarredProject } from '../src/modules/projects/entities/starred-project.entity.js';
import { Project } from '../src/modules/projects/entities/project.entity.js';
import { Task } from '../src/modules/tasks/entities/task.entity.js';
import { Status } from '../src/modules/projects/entities/status.entity.js';
import { WorkType } from '../src/modules/projects/entities/work-type.entity.js';
import { Workflow } from '../src/modules/projects/entities/workflow.entity.js';
import { WorkflowTransition } from '../src/modules/projects/entities/workflow-transition.entity.js';
import { CustomField } from '../src/modules/projects/entities/custom-field.entity.js';
import { CustomFieldValue } from '../src/modules/tasks/entities/custom-field-value.entity.js';
import { Sprint } from '../src/modules/sprints/entities/sprint.entity.js';
import { TaskComment } from '../src/modules/collaboration/entities/task-comment.entity.js';
import { TaskAttachment } from '../src/modules/collaboration/entities/task-attachment.entity.js';
import { AiAnalysis } from '../src/modules/ai-document/entities/ai-analysis.entity.js';
import { Label } from '../src/modules/projects/entities/label.entity.js';
import { TaskLabel } from '../src/modules/projects/entities/task-label.entity.js';
import { WorkspaceMember } from '../src/modules/workspaces/entities/workspace-member.entity.js';
import { Notification } from '../src/modules/notifications/entities/notification.entity.js';

describe('P0 Security, RBAC 2-Tier & Business Rules (E2E - Supertest + PostgreSQL)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let configService: ConfigService;

  const runId = Date.now().toString(36);
  const createdUserIds: string[] = [];
  const createdWorkspaceIds: string[] = [];

  let ownerUser: User;
  let adminUser: User;
  let memberUser: User;
  let viewerUser: User;
  let outsiderUser: User;

  let ownerToken: string;
  let adminToken: string;
  let memberToken: string;
  let viewerToken: string;
  let outsiderToken: string;

  let wsAdminRole: Role;
  let wsMemberRole: Role;
  let projMemberRole: Role;
  let projViewerRole: Role;

  let wsAId: string;
  let wsASlug: string;
  let wsBId: string;
  let wsBSlug: string;

  let webProjectAId: string;
  let secretProjectAId: string;
  let webProjectBId: string;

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
    app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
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
    const roleRepo = dataSource.getRepository(Role);

    const roles = await roleRepo.find();
    wsAdminRole = roles.find((r) => r.scope === RoleScope.WORKSPACE && r.name === 'ADMIN')!;
    wsMemberRole = roles.find((r) => r.scope === RoleScope.WORKSPACE && r.name === 'MEMBER')!;
    projMemberRole = roles.find((r) => r.scope === RoleScope.PROJECT && r.name === 'MEMBER')!;
    projViewerRole = roles.find((r) => r.scope === RoleScope.PROJECT && r.name === 'VIEWER')!;

    expect(wsAdminRole).toBeDefined();
    expect(wsMemberRole).toBeDefined();
    expect(projMemberRole).toBeDefined();
    expect(projViewerRole).toBeDefined();

    const createTestUser = async (prefix: string) => {
      const saved = await userRepo.save(
        userRepo.create({
          email: `e2e-${prefix}-${runId}@tasko.test`,
          full_name: `E2E ${prefix} ${runId}`,
          password_hash: 'not-used-in-jwt-e2e',
          is_active: true,
        }),
      );
      createdUserIds.push(saved.id);
      return saved;
    };

    ownerUser = await createTestUser('owner');
    adminUser = await createTestUser('admin');
    memberUser = await createTestUser('member');
    viewerUser = await createTestUser('viewer');
    outsiderUser = await createTestUser('outsider');

    ownerToken = signToken(ownerUser);
    adminToken = signToken(adminUser);
    memberToken = signToken(memberUser);
    viewerToken = signToken(viewerUser);
    outsiderToken = signToken(outsiderUser);

    // Tạo Workspace A (Owner) & Workspace B (Outsider) qua HTTP thật
    wsASlug = `e2e-wsa-${runId}`;
    wsBSlug = `e2e-wsb-${runId}`;

    const wsARes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: `WS A ${runId}`, slug: wsASlug })
      .expect(201);
    wsAId = wsARes.body.data.id;
    createdWorkspaceIds.push(wsAId);
    expect(wsARes.body.data.permissions).toContain('WORKSPACE_PROJECT_CREATE');

    const wsBRes = await request(app.getHttpServer())
      .post('/api/v1/workspaces')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ name: `WS B ${runId}`, slug: wsBSlug })
      .expect(201);
    wsBId = wsBRes.body.data.id;
    createdWorkspaceIds.push(wsBId);

    // Thêm Admin, Member, Viewer vào Workspace A
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: adminUser.email, roleId: wsAdminRole.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberUser.email, roleId: wsMemberRole.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: viewerUser.email, roleId: wsMemberRole.id })
      .expect(201);

    // Cũng thêm Owner vào Workspace B (làm ADMIN) để kiểm thử trùng project.key giữa 2 Workspace
    await request(app.getHttpServer())
      .post(`/api/v1/workspaces/${wsBId}/members`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ email: ownerUser.email, roleId: wsAdminRole.id })
      .expect(201);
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
            await dataSource.getRepository(TaskComment).delete({ task_id: In(taskIds) });
            await dataSource.getRepository(TaskAttachment).delete({ task_id: In(taskIds) });
            await dataSource.getRepository(CustomFieldValue).delete({ taskId: In(taskIds) });
            await dataSource.getRepository(TaskLabel).delete({ taskId: In(taskIds) });
            await dataSource.getRepository(Task).delete({ id: In(taskIds) });
          }

          await dataSource.getRepository(AiAnalysis).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(StarredProject).delete({ projectId: In(projectIds) });
          await dataSource.getRepository(ProjectMember).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(Sprint).delete({ project_id: In(projectIds) });
          await dataSource.getRepository(CustomField).delete({ projectId: In(projectIds) });
          await dataSource.getRepository(Label).delete({ projectId: In(projectIds) });

          const workflows = await dataSource.getRepository(Workflow).find({
            where: { projectId: In(projectIds) },
            select: { id: true },
          });
          const wfIds = workflows.map((w) => w.id);
          if (wfIds.length > 0) {
            await dataSource.getRepository(WorkflowTransition).delete({ workflowId: In(wfIds) });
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
        await dataSource.getRepository(Notification).delete({ userId: In(createdUserIds) });
        await dataSource.getRepository(User).delete({ id: In(createdUserIds) });
      }
    }

    if (app) {
      await app.close();
    }
  }, 30000);

  it('1. GET /api/v1/health trả về 200 kèm HTTP Security Headers từ Helmet', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('2. Quyền tạo Project (WORKSPACE_PROJECT_CREATE): OWNER & ADMIN tạo được, MEMBER bị chặn 403', async () => {
    // Workspace MEMBER không có quyền tạo dự án -> 403
    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        name: 'Forbidden Member Project',
        key: 'FMP',
        workspaceId: wsAId,
      })
      .expect(403);

    // Workspace OWNER tạo dự án WEB trong WS A -> 201
    const webARes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: `Web Project A ${runId}`,
        key: 'WEB',
        workspaceId: wsAId,
      })
      .expect(201);
    webProjectAId = webARes.body.data.id;

    // Workspace ADMIN tạo dự án kín SEC trong WS A -> 201
    const secRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Secret Project ${runId}`,
        key: 'SEC',
        workspaceId: wsAId,
      })
      .expect(201);
    secretProjectAId = secRes.body.data.id;

    // Tạo thêm dự án trùng key 'WEB' ở WS B
    const webBRes = await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({
        name: `Web Project B ${runId}`,
        key: 'WEB',
        workspaceId: wsBId,
      })
      .expect(201);
    webProjectBId = webBRes.body.data.id;

    // Thêm memberUser (MEMBER) và viewerUser (VIEWER) vào riêng dự án WEB (KHÔNG thêm vào SEC)
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${webProjectAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: memberUser.id, roleId: projMemberRole.id })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${webProjectAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: viewerUser.id, roleId: projViewerRole.id })
      .expect(201);
  });

  it('3. Khóa triệt để toàn bộ 6 route :projectId (chống RBAC Bypass & Cross-Tenant IDOR)', async () => {
    // VIEWER gọi PATCH settings -> 403 (trước đây bị bypass do request.baseUrl === "")
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${webProjectAId}/settings`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Hacked by Viewer' })
      .expect(403);

    // VIEWER gọi DELETE project -> 403
    await request(app.getHttpServer())
      .delete(`/api/v1/projects/${webProjectAId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(403);

    // Cross-Tenant Outsider gọi GET statuses / work-types của WS A -> 403 (trước đây bị IDOR!)
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}/statuses`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}/work-types`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(403);

    // Workspace MEMBER không thuộc dự án kín SEC -> bị chặn 403 trên tất cả route :projectId
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${secretProjectAId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${secretProjectAId}/star`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${secretProjectAId}/statuses`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Workspace ADMIN sửa settings hợp lệ -> 200
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${webProjectAId}/settings`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Updated by WS Admin' })
      .expect(200);
  });

  it('4. Project Private theo thành viên trong danh sách GET /projects & Search', async () => {
    // Tạo 1 task trong dự án kín SEC để kiểm chứng không rò rỉ trong Search
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${secretProjectAId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: `TopSecretTask-${runId}` })
      .expect(201);

    // Workspace MEMBER gọi GET /projects?workspaceId=wsA -> chỉ thấy WEB, KHÔNG thấy SEC
    const memberProjectsRes = await request(app.getHttpServer())
      .get(`/api/v1/projects?workspaceId=${wsAId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    const memberProjIds = memberProjectsRes.body.data.map((p: any) => p.id);
    expect(memberProjIds).toContain(webProjectAId);
    expect(memberProjIds).not.toContain(secretProjectAId);

    // Workspace ADMIN thấy cả WEB và SEC
    const adminProjectsRes = await request(app.getHttpServer())
      .get(`/api/v1/projects?workspaceId=${wsAId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const adminProjIds = adminProjectsRes.body.data.map((p: any) => p.id);
    expect(adminProjIds).toContain(webProjectAId);
    expect(adminProjIds).toContain(secretProjectAId);

    // Search trong workspace & toàn cục của MEMBER không lộ dự án SEC và không lộ task SEC
    const wsSearchRes = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/${wsASlug}/search?q=Secret`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(wsSearchRes.body.data.projects).toHaveLength(0);
    expect(wsSearchRes.body.data.tasks).toHaveLength(0);

    const globalSearchRes = await request(app.getHttpServer())
      .get(`/api/v1/workspaces/search?q=TopSecretTask-${runId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(globalSearchRes.body.data.tasks).toHaveLength(0);
  });

  it('5. Bảo vệ Workspace OWNER khỏi bị ADMIN kick/hạ quyền & chặn thêm người ngoài vào Project', async () => {
    // ADMIN không được xóa OWNER
    await request(app.getHttpServer())
      .delete(`/api/v1/workspaces/${wsAId}/members/${ownerUser.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(403);

    // ADMIN không được hạ quyền OWNER
    await request(app.getHttpServer())
      .patch(`/api/v1/workspaces/${wsAId}/members/${ownerUser.id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roleId: wsMemberRole.id })
      .expect(403);

    // Không cho phép thêm người ngoài Workspace (outsiderUser) trực tiếp vào Project WEB của WS A
    await request(app.getHttpServer())
      .post(`/api/v1/projects/${webProjectAId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: outsiderUser.id, roleId: projMemberRole.id })
      .expect(400);

    // Đảm bảo outsiderUser KHÔNG bị tự động chèn vào workspace_members của WS A
    const outsiderWsMembership = await dataSource.getRepository(WorkspaceMember).findOne({
      where: { workspace_id: wsAId, user_id: outsiderUser.id },
    });
    expect(outsiderWsMembership).toBeNull();
  });

  it('6. Xung đột project.key liên Workspace (X-Workspace-Slug) & không lỗi 500 22P02 với key rác', async () => {
    const resA = await request(app.getHttpServer())
      .get('/api/v1/projects/WEB')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Workspace-Slug', wsASlug)
      .expect(200);
    expect(resA.body.data.id).toBe(webProjectAId);

    const resB = await request(app.getHttpServer())
      .get('/api/v1/projects/WEB')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('X-Workspace-Slug', wsBSlug)
      .expect(200);
    expect(resB.body.data.id).toBe(webProjectBId);

    // Key không tồn tại (không phải UUID) trả 404 thay vì 500 PostgreSQL 22P02
    await request(app.getHttpServer())
      .get('/api/v1/projects/NOT_A_UUID_KEY_999')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(404);
  });

  it('7. Workflow nghiêm ngặt: chặn cứng (400 Bad Request) khi kéo ngược trái ma trận transitions', async () => {
    // Lấy danh sách statuses và workflows của dự án WEB A
    const statusesRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}/statuses`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const statuses = statusesRes.body.data as Array<{ id: string; category: string }>;
    const todo = statuses.find((s) => s.category === 'TODO')!;
    const inProgress = statuses.find((s) => s.category === 'IN_PROGRESS')!;
    const done = statuses.find((s) => s.category === 'DONE')!;

    const wfRes = await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}/workflows`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const workflowId = wfRes.body.data[0].id;

    // Cấu hình ma trận CHỈ CHO ĐI XUÔI: To Do -> In Progress -> Done
    await request(app.getHttpServer())
      .put(`/api/v1/projects/${webProjectAId}/workflows/${workflowId}/transitions`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        transitions: [
          { fromStatusId: todo.id, toStatusId: inProgress.id },
          { fromStatusId: inProgress.id, toStatusId: done.id },
        ],
      })
      .expect(200);

    // Tạo task ở To Do -> kéo sang In Progress (hợp lệ: 200)
    const createTaskRes = await request(app.getHttpServer())
      .post(`/api/v1/projects/${webProjectAId}/tasks`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Strict Workflow Task', statusId: todo.id })
      .expect(201);
    const taskId = createTaskRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${webProjectAId}/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ toStatusId: inProgress.id, position: 1000 })
      .expect(200);

    // Kéo ngược In Progress -> To Do (trái ma trận) -> PHẢI BỊ CHẶN CỨNG 400!
    await request(app.getHttpServer())
      .patch(`/api/v1/projects/${webProjectAId}/tasks/${taskId}/move`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ toStatusId: todo.id, position: 1000 })
      .expect(400);
  });

  it('8. Đóng vĩnh viễn Zombie Access: xóa khỏi Workspace mất toàn bộ quyền dự án & xóa project_members/starred', async () => {
    // Trước khi bị xóa: memberUser xem & gắn sao dự án WEB thành công
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/projects/${webProjectAId}/star`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Owner xóa memberUser khỏi Workspace A
    await request(app.getHttpServer())
      .delete(`/api/v1/workspaces/${wsAId}/members/${memberUser.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Ngay lập tức bị 403 trên mọi endpoint dự án WEB
    await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/projects/${webProjectAId}/tasks`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    // Danh sách Starred cũng không còn dự án WEB
    const starredRes = await request(app.getHttpServer())
      .get('/api/v1/projects/starred')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(starredRes.body.data).toHaveLength(0);

    // Kiểm chứng DB đã cascade sạch project_members & starred_projects
    const residualPm = await dataSource.getRepository(ProjectMember).findOne({
      where: { project_id: webProjectAId, user_id: memberUser.id },
    });
    const residualStar = await dataSource.getRepository(StarredProject).findOne({
      where: { projectId: webProjectAId, userId: memberUser.id },
    });
    expect(residualPm).toBeNull();
    expect(residualStar).toBeNull();
  });

  it('9. Chống User Enumeration bằng wildcard % trên GET /api/v1/users/search', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/users/search?q=%25')
      .set('Authorization', `Bearer ${outsiderToken}`)
      .expect(200);
    expect(res.body.data).toEqual([]);
  });
});
