import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway.js';

describe('RealtimeGateway - Unit Tests', () => {
  let gateway: RealtimeGateway;
  let jwtService: any;
  let configService: any;
  let projectAccessResolver: any;

  beforeEach(() => {
    jwtService = {
      verifyAsync: vi.fn(),
    };
    configService = {
      get: vi.fn().mockReturnValue('test-secret'),
    };
    projectAccessResolver = {
      isUuid: vi.fn((val: string) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val),
      ),
      isUserActive: vi.fn().mockResolvedValue(true),
      resolveProject: vi.fn(),
      assertProjectAccess: vi.fn(),
    };

    gateway = new RealtimeGateway(jwtService, configService, projectAccessResolver);
  });

  it('ngắt kết nối socket khi thiếu hoặc sai JWT token hoặc tài khoản bị vô hiệu hóa', async () => {
    const clientNoToken: any = {
      handshake: { auth: {}, headers: {} },
      data: {},
      join: vi.fn(),
      disconnect: vi.fn(),
    };

    await gateway.handleConnection(clientNoToken);
    expect(clientNoToken.disconnect).toHaveBeenCalledWith(true);

    jwtService.verifyAsync.mockRejectedValueOnce(new Error('invalid token'));
    const clientBadToken: any = {
      handshake: { auth: { token: 'bad.jwt' }, headers: {} },
      data: {},
      join: vi.fn(),
      disconnect: vi.fn(),
    };

    await gateway.handleConnection(clientBadToken);
    expect(clientBadToken.disconnect).toHaveBeenCalledWith(true);

    jwtService.verifyAsync.mockResolvedValueOnce({ sub: 'inactive-user' });
    projectAccessResolver.isUserActive.mockResolvedValueOnce(false);
    const clientInactive: any = {
      handshake: { auth: { token: 'valid.jwt' }, headers: {} },
      data: {},
      join: vi.fn(),
      disconnect: vi.fn(),
    };

    await gateway.handleConnection(clientInactive);
    expect(clientInactive.disconnect).toHaveBeenCalledWith(true);
    expect(clientInactive.join).not.toHaveBeenCalled();
  });

  it('xác thực JWT hợp lệ + tài khoản đang hoạt động và tự động join room user:<id>', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-123' });
    projectAccessResolver.isUserActive.mockResolvedValue(true);

    const client: any = {
      handshake: { auth: { token: 'valid.jwt' }, headers: {} },
      data: {},
      join: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
    };

    await gateway.handleConnection(client);

    expect(client.data.userId).toBe('user-123');
    expect(client.join).toHaveBeenCalledWith('user:user-123');
    expect(client.disconnect).not.toHaveBeenCalled();
  });

  it('cho phép thành viên dự án join room project:<id> và từ chối người không thuộc dự án kín', async () => {
    const mockProject = {
      id: 'proj-1',
      key: 'TASKO',
      workspace_id: 'ws-1',
      owner_id: 'owner-1',
    };
    projectAccessResolver.resolveProject.mockResolvedValue(mockProject);

    const client: any = {
      data: { userId: 'user-123' },
      join: vi.fn().mockResolvedValue(undefined),
      leave: vi.fn().mockResolvedValue(undefined),
    };

    // Không thuộc project_members -> assertProjectAccess ném ForbiddenException -> từ chối
    projectAccessResolver.assertProjectAccess.mockRejectedValueOnce(
      new ForbiddenException('Bạn không phải là thành viên của dự án này!'),
    );
    const denied = await gateway.handleJoinProject(client, {
      projectId: 'TASKO',
      workspaceSlug: 'ws-1',
    });
    expect(denied).toEqual({ ok: false });
    expect(client.join).not.toHaveBeenCalled();

    // Có quyền PROJECT_VIEW_ONLY -> cho phép join room project:proj-1
    projectAccessResolver.assertProjectAccess.mockResolvedValueOnce({
      project: mockProject,
    });
    const allowed = await gateway.handleJoinProject(client, {
      projectId: 'TASKO',
      workspaceSlug: 'ws-1',
    });
    expect(allowed).toEqual({ ok: true, projectId: 'proj-1' });
    expect(client.join).toHaveBeenCalledWith('project:proj-1');
  });

  it('evictUserFromProjects buộc các socket của user rời khỏi danh sách room project:<id>', async () => {
    const socketsLeaveMock = vi.fn();
    const inMock = vi.fn().mockReturnValue({ socketsLeave: socketsLeaveMock });
    gateway.server = { in: inMock } as any;

    await gateway.evictUserFromProjects('user-removed', ['proj-1', 'proj-2']);

    expect(inMock).toHaveBeenCalledWith('user:user-removed');
    expect(socketsLeaveMock).toHaveBeenCalledWith(['project:proj-1', 'project:proj-2']);
  });

  it('emitToProject và emitToUser phát đúng room và payload', () => {
    const emitMock = vi.fn();
    const toMock = vi.fn().mockReturnValue({ emit: emitMock });
    gateway.server = { to: toMock } as any;

    gateway.emitToProject('proj-1', 'task:updated', { actorId: 'u-1' });
    expect(toMock).toHaveBeenCalledWith('project:proj-1');
    expect(emitMock).toHaveBeenCalledWith('task:updated', { actorId: 'u-1', projectId: 'proj-1' });

    gateway.emitToUser('user-2', 'notification:new', { notification: { id: 'n-1' } });
    expect(toMock).toHaveBeenCalledWith('user:user-2');
    expect(emitMock).toHaveBeenCalledWith('notification:new', { notification: { id: 'n-1' } });
  });
});
