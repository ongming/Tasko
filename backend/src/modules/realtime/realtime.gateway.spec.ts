import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RealtimeGateway } from './realtime.gateway.js';
import { Project } from '../projects/entities/project.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';

describe('RealtimeGateway - Unit Tests', () => {
  let gateway: RealtimeGateway;
  let jwtService: any;
  let configService: any;
  let dataSource: any;
  let projectRepo: any;
  let wsMemberRepo: any;
  let projMemberRepo: any;

  beforeEach(() => {
    jwtService = {
      verifyAsync: vi.fn(),
    };
    configService = {
      get: vi.fn().mockReturnValue('test-secret'),
    };
    projectRepo = {
      findOne: vi.fn(),
    };
    wsMemberRepo = {
      findOne: vi.fn(),
    };
    projMemberRepo = {
      findOne: vi.fn(),
    };
    dataSource = {
      getRepository: vi.fn((entity: any) => {
        if (entity === Project) return projectRepo;
        if (entity === WorkspaceMember) return wsMemberRepo;
        if (entity === ProjectMember) return projMemberRepo;
        return null;
      }),
    };

    gateway = new RealtimeGateway(jwtService, configService, dataSource);
  });

  it('ngắt kết nối socket khi thiếu hoặc sai JWT token', async () => {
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
  });

  it('xác thực JWT hợp lệ và tự động join room user:<id>', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: 'user-123' });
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

  it('cho phép thành viên hợp lệ join room project:<id> và từ chối người ngoài', async () => {
    projectRepo.findOne.mockResolvedValue({
      id: 'proj-1',
      key: 'TASKO',
      workspace_id: 'ws-1',
      owner_id: 'owner-1',
    });

    const client: any = {
      data: { userId: 'user-123' },
      join: vi.fn().mockResolvedValue(undefined),
      leave: vi.fn().mockResolvedValue(undefined),
    };

    // Không thuộc workspace & không thuộc project -> từ chối
    wsMemberRepo.findOne.mockResolvedValue(null);
    projMemberRepo.findOne.mockResolvedValue(null);
    const denied = await gateway.handleJoinProject(client, 'TASKO');
    expect(denied).toEqual({ ok: false });
    expect(client.join).not.toHaveBeenCalled();

    // Thuộc workspace -> cho phép join room project:proj-1
    wsMemberRepo.findOne.mockResolvedValue({ workspace_id: 'ws-1', user_id: 'user-123' });
    const allowed = await gateway.handleJoinProject(client, 'TASKO');
    expect(allowed).toEqual({ ok: true, projectId: 'proj-1' });
    expect(client.join).toHaveBeenCalledWith('project:proj-1');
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
