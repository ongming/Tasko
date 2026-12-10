import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { Server, Socket } from 'socket.io';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectAccessResolver } from '../rbac/project-access-resolver.service.js';

function resolveCorsOrigins(): string[] {
  const fromEnv = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && fromEnv.length > 0) {
    return Array.from(new Set(fromEnv));
  }

  return Array.from(
    new Set([...fromEnv, 'http://localhost:5173', 'http://127.0.0.1:5173']),
  );
}

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: resolveCorsOrigins(),
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server?: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly projectAccessResolver?: ProjectAccessResolver,
  ) {}

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake?.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const headerAuth = client.handshake?.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
      return headerAuth.slice(7).trim();
    }
    return null;
  }

  private getJwtSecret(): string | null {
    const secret =
      this.configService?.get<string>('jwt.accessSecret')?.trim() ||
      process.env.JWT_ACCESS_SECRET?.trim();
    if (secret) {
      return secret;
    }
    if (process.env.NODE_ENV === 'production') {
      this.logger.error('Thiếu cấu hình JWT_ACCESS_SECRET cho RealtimeGateway ở môi trường production!');
      return null;
    }
    return 'tasko_dev_access_secret_only';
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token || !this.jwtService) {
        client.disconnect(true);
        return;
      }

      const secret = this.getJwtSecret();
      if (!secret) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<{ sub?: string }>(token, { secret });
      if (!payload?.sub) {
        client.disconnect(true);
        return;
      }

      // Kiểm tra trạng thái hoạt động của tài khoản trong CSDL (chặn tài khoản đã bị vô hiệu hóa)
      if (this.projectAccessResolver) {
        const active = await this.projectAccessResolver.isUserActive(payload.sub);
        if (!active) {
          client.disconnect(true);
          return;
        }
      }

      client.data.userId = payload.sub;
      await client.join(`user:${payload.sub}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    if (client.data?.userId) {
      this.logger.debug(`Socket disconnected for user=${client.data.userId}`);
    }
  }

  private async resolveAuthorizedProject(
    userId: string,
    identifier: string,
    workspaceSlug?: string,
    workspaceId?: string,
  ): Promise<Project | null> {
    if (!this.projectAccessResolver || !identifier?.trim()) {
      return null;
    }

    try {
      const project = await this.projectAccessResolver.resolveProject(identifier, {
        userId,
        workspaceSlug,
        workspaceId,
      });
      if (!project) {
        return null;
      }

      await this.projectAccessResolver.assertProjectAccess(userId, project, [
        'PROJECT_VIEW_ONLY',
      ]);
      return project;
    } catch {
      return null;
    }
  }

  @SubscribeMessage('project:join')
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload:
      | string
      | {
          projectId?: string;
          projectKey?: string;
          projectIdOrKey?: string;
          workspaceSlug?: string;
          workspaceId?: string;
        },
  ): Promise<{ ok: boolean; projectId?: string }> {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return { ok: false };

    const identifier =
      typeof payload === 'string'
        ? payload
        : payload?.projectId || payload?.projectKey || payload?.projectIdOrKey || '';
    const workspaceSlug = typeof payload === 'object' ? payload?.workspaceSlug : undefined;
    const workspaceId = typeof payload === 'object' ? payload?.workspaceId : undefined;

    const project = await this.resolveAuthorizedProject(
      userId,
      identifier,
      workspaceSlug,
      workspaceId,
    );
    if (!project) return { ok: false };

    await client.join(`project:${project.id}`);
    return { ok: true, projectId: project.id };
  }

  @SubscribeMessage('project:leave')
  async handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload:
      | string
      | {
          projectId?: string;
          projectIdOrKey?: string;
          workspaceSlug?: string;
          workspaceId?: string;
        },
  ): Promise<{ ok: boolean }> {
    const identifier =
      typeof payload === 'string'
        ? payload
        : payload?.projectId || payload?.projectIdOrKey || '';
    if (!identifier?.trim()) return { ok: false };

    const userId = client.data?.userId as string | undefined;
    const workspaceSlug = typeof payload === 'object' ? payload?.workspaceSlug : undefined;
    const workspaceId = typeof payload === 'object' ? payload?.workspaceId : undefined;

    if (this.projectAccessResolver?.isUuid(identifier)) {
      await client.leave(`project:${identifier.trim()}`);
      return { ok: true };
    }

    if (this.projectAccessResolver) {
      try {
        const project = await this.projectAccessResolver.resolveProject(identifier, {
          userId,
          workspaceSlug,
          workspaceId,
        });
        if (project) {
          await client.leave(`project:${project.id}`);
        }
      } catch {
        // Bỏ qua khi leave với key mơ hồ
      }
    }
    return { ok: true };
  }

  /**
   * Thu hồi quyền nhận sự kiện realtime ngay lập tức cho các socket đang kết nối của user
   * (dùng khi xóa thành viên khỏi Workspace hoặc Project để chống Zombie Realtime)
   */
  async evictUserFromProjects(userId: string, projectIds: string[]): Promise<void> {
    if (!this.server || !userId || projectIds.length === 0) {
      return;
    }

    const rooms = projectIds.filter(Boolean).map((id) => `project:${id}`);
    if (rooms.length === 0) {
      return;
    }

    try {
      const userChannel = this.server.in(`user:${userId}`);
      if (typeof userChannel.socketsLeave === 'function') {
        userChannel.socketsLeave(rooms);
      } else if (typeof userChannel.fetchSockets === 'function') {
        const sockets = await userChannel.fetchSockets();
        for (const s of sockets) {
          for (const room of rooms) {
            s.leave(room);
          }
        }
      }
    } catch (err) {
      this.logger.warn(
        `Không thể evict socket cho user=${userId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  emitToProject(projectId: string, event: string, payload: Record<string, any> = {}): void {
    if (!this.server || !projectId) return;
    this.server.to(`project:${projectId}`).emit(event, { ...payload, projectId });
  }

  emitToUser(userId: string, event: string, payload: Record<string, any> = {}): void {
    if (!this.server || !userId) return;
    this.server.to(`user:${userId}`).emit(event, payload);
  }
}
