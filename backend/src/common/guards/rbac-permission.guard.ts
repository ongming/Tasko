import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY } from '../decorators/require-permission.decorator.js';
import { ProjectAccessResolver } from '../../modules/rbac/project-access-resolver.service.js';

@Injectable()
export class RbacPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly projectAccessResolver: ProjectAccessResolver,
  ) {}

  private readHeaderString(
    headers: Record<string, unknown> | undefined,
    name: string,
  ): string | undefined {
    const raw = headers?.[name];
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim();
    }
    if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim()) {
      return raw[0].trim();
    }
    return undefined;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user || !user.id) {
      throw new ForbiddenException('Yêu cầu xác thực người dùng!');
    }

    const params = request.params || {};
    const body = request.body || {};
    const query = request.query || {};
    const headers = request.headers || {};

    // 1. Xác định ngữ cảnh Project (KHÔNG còn phụ thuộc request.baseUrl)
    let projectIdentifier: string | null =
      (typeof params.projectId === 'string' && params.projectId.trim()) ||
      (typeof body.projectId === 'string' && body.projectId.trim()) ||
      null;

    if (!projectIdentifier && typeof params.sprintId === 'string' && params.sprintId.trim()) {
      projectIdentifier = await this.projectAccessResolver.resolveProjectIdFromSprint(
        params.sprintId.trim(),
      );
    }

    if (!projectIdentifier && typeof params.taskId === 'string' && params.taskId.trim()) {
      projectIdentifier = await this.projectAccessResolver.resolveProjectIdFromTask(
        params.taskId.trim(),
      );
    }

    // =========================================================================
    // NGỮ CẢNH PROJECT
    // =========================================================================
    if (projectIdentifier) {
      const workspaceIdHint =
        (typeof params.wsId === 'string' && params.wsId.trim()) ||
        (typeof params.workspaceId === 'string' && params.workspaceId.trim()) ||
        (typeof query.workspaceId === 'string' && query.workspaceId.trim()) ||
        (typeof body.workspaceId === 'string' && body.workspaceId.trim()) ||
        this.readHeaderString(headers, 'x-workspace-id') ||
        undefined;

      const workspaceSlugHint =
        (typeof params.slug === 'string' && params.slug.trim()) ||
        (typeof query.workspaceSlug === 'string' && query.workspaceSlug.trim()) ||
        this.readHeaderString(headers, 'x-workspace-slug') ||
        undefined;

      const project = await this.projectAccessResolver.resolveProject(projectIdentifier, {
        userId: user.id,
        workspaceId: workspaceIdHint,
        workspaceSlug: workspaceSlugHint,
      });

      if (!project) {
        throw new NotFoundException('Dự án không tồn tại!');
      }

      await this.projectAccessResolver.assertProjectAccess(
        user.id,
        project,
        requiredPermissions,
      );

      // Gắn project đã giải mã chuẩn xác và chuẩn hóa param để service không bị mơ hồ project.key
      request.resolvedProject = project;
      if (typeof params.projectId === 'string') {
        request.params.projectId = project.id;
      }

      return true;
    }

    // =========================================================================
    // NGỮ CẢNH WORKSPACE
    // =========================================================================
    const workspaceIdentifier: string | null =
      (typeof params.wsId === 'string' && params.wsId.trim()) ||
      (typeof params.workspaceId === 'string' && params.workspaceId.trim()) ||
      (typeof params.slug === 'string' && params.slug.trim()) ||
      (typeof body.workspaceId === 'string' && body.workspaceId.trim()) ||
      (typeof query.workspaceId === 'string' && query.workspaceId.trim()) ||
      null;

    if (workspaceIdentifier) {
      await this.projectAccessResolver.assertWorkspacePermission(
        user.id,
        workspaceIdentifier,
        requiredPermissions,
      );
      return true;
    }

    // =========================================================================
    // FAIL-CLOSED: Có @RequirePermission nhưng không xác định được phạm vi Project/Workspace
    // =========================================================================
    throw new ForbiddenException(
      'Không thể xác định phạm vi phân quyền cho yêu cầu này!',
    );
  }
}
