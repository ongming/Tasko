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
import { DataSource } from 'typeorm';
import type { Server, Socket } from 'socket.io';
import { Project } from '../projects/entities/project.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: Array.from(
      new Set(
        [
          process.env.FRONTEND_URL,
          'http://localhost:5173',
          'http://127.0.0.1:5173',
        ].filter((u): u is string => Boolean(u)),
      ),
    ),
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
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  private isUuid(val: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
  }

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

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractToken(client);
      if (!token || !this.jwtService) {
        client.disconnect(true);
        return;
      }

      const secret =
        this.configService?.get<string>('jwt.accessSecret') ||
        process.env.JWT_ACCESS_SECRET ||
        'tasko_access_secret_fallback';

      const payload = await this.jwtService.verifyAsync<{ sub?: string }>(token, { secret });
      if (!payload?.sub) {
        client.disconnect(true);
        return;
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
  ): Promise<Project | null> {
    if (!this.dataSource || !identifier) return null;

    const projectRepo = this.dataSource.getRepository(Project);
    const project = this.isUuid(identifier)
      ? await projectRepo.findOne({ where: { id: identifier } })
      : (await projectRepo.findOne({ where: { key: identifier.toUpperCase() } })) ||
        (await projectRepo.findOne({ where: { id: identifier } }));

    if (!project) return null;

    const [wsMember, projMember] = await Promise.all([
      this.dataSource.getRepository(WorkspaceMember).findOne({
        where: { workspace_id: project.workspace_id, user_id: userId },
      }),
      this.dataSource.getRepository(ProjectMember).findOne({
        where: { project_id: project.id, user_id: userId },
      }),
    ]);

    if (!wsMember && !projMember && project.owner_id !== userId) {
      return null;
    }

    return project;
  }

  @SubscribeMessage('project:join')
  async handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { projectId?: string; projectKey?: string; projectIdOrKey?: string },
  ): Promise<{ ok: boolean; projectId?: string }> {
    const userId = client.data?.userId as string | undefined;
    if (!userId) return { ok: false };

    const identifier =
      typeof payload === 'string'
        ? payload
        : payload?.projectId || payload?.projectKey || payload?.projectIdOrKey || '';

    const project = await this.resolveAuthorizedProject(userId, identifier);
    if (!project) return { ok: false };

    await client.join(`project:${project.id}`);
    return { ok: true, projectId: project.id };
  }

  @SubscribeMessage('project:leave')
  async handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: string | { projectId?: string; projectIdOrKey?: string },
  ): Promise<{ ok: boolean }> {
    const identifier =
      typeof payload === 'string'
        ? payload
        : payload?.projectId || payload?.projectIdOrKey || '';
    if (!identifier) return { ok: false };

    if (this.isUuid(identifier)) {
      await client.leave(`project:${identifier}`);
    } else if (this.dataSource) {
      const project = await this.dataSource
        .getRepository(Project)
        .findOne({ where: { key: identifier.toUpperCase() } });
      if (project) {
        await client.leave(`project:${project.id}`);
      }
    }
    return { ok: true };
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
