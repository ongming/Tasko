import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { extname } from 'node:path';
import { TaskAttachment } from './entities/task-attachment.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectMember, ProjectRole } from '../projects/entities/project-member.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../workspaces/enums/workspace-role.enum.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { ProjectAccessResolver } from '../rbac/project-access-resolver.service.js';
import {
  buildPaginationMeta,
  normalizePagination,
  type PaginatedResult,
  type PaginationQueryDto,
} from '../../common/dto/pagination-query.dto.js';
import {
  CLOUDINARY_SERVICE,
  type CloudinaryResourceType,
  type ICloudinaryService,
} from '../cloudinary/interfaces/cloudinary-service.interface.js';

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
  '.csv',
  '.zip',
]);

export const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.js',
  '.mjs',
  '.cjs',
  '.msi',
  '.dll',
  '.ps1',
  '.vbs',
  '.scr',
  '.com',
]);

export interface TaskAttachmentUploaderResponse {
  id: string;
  fullName: string;
  avatarUrl: string | null;
}

export interface TaskAttachmentResponse {
  id: string;
  taskId: string;
  userId: string | null;
  fileName: string;
  fileUrl: string;
  publicId: string;
  resourceType: CloudinaryResourceType;
  mimeType: string;
  fileSize: number;
  uploader: TaskAttachmentUploaderResponse | null;
  createdAt: Date;
}

export function normalizeMulterFileName(rawName: string): string {
  const trimmed = (rawName || 'untitled').trim();
  if (!trimmed) return 'untitled';

  let hasHighLatin1 = false;
  let allWithinLatin1 = true;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code > 0xff) {
      allWithinLatin1 = false;
      break;
    }
    if (code >= 0x80) {
      hasHighLatin1 = true;
    }
  }

  if (hasHighLatin1 && allWithinLatin1) {
    try {
      const decoded = Buffer.from(trimmed, 'latin1').toString('utf8');
      if (
        decoded &&
        !decoded.includes('\uFFFD') &&
        Buffer.from(decoded, 'utf8').toString('latin1') === trimmed
      ) {
        return decoded.slice(0, 255);
      }
    } catch {
      // Giữ nguyên tên gốc nếu không phải chuỗi UTF-8 bị đọc nhầm sang latin1
    }
  }

  return trimmed.slice(0, 255);
}

@Injectable()
export class AttachmentsService {
  private readonly logger = new Logger(AttachmentsService.name);

  constructor(
    @InjectRepository(TaskAttachment)
    private readonly attachmentRepository: Repository<TaskAttachment>,
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(ProjectMember)
    private readonly projectMemberRepository: Repository<ProjectMember>,
    @InjectRepository(WorkspaceMember)
    private readonly workspaceMemberRepository: Repository<WorkspaceMember>,
    @Inject(CLOUDINARY_SERVICE)
    private readonly cloudinaryService: ICloudinaryService,
    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
    @Optional()
    private readonly projectAccessResolver?: ProjectAccessResolver,
  ) {}

  private isUuid(val: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
  }

  private async resolveProject(projectIdOrKey: string): Promise<Project> {
    let project: Project | null = null;
    if (this.projectAccessResolver) {
      project = await this.projectAccessResolver.resolveProject(projectIdOrKey);
    } else if (this.isUuid(projectIdOrKey)) {
      project = await this.projectRepository.findOne({ where: { id: projectIdOrKey } });
    } else {
      project = await this.projectRepository.findOne({
        where: { key: projectIdOrKey.toUpperCase() },
      });
    }

    if (!project) {
      throw new NotFoundException('Dự án không tồn tại!');
    }
    return project;
  }

  private async resolveTaskInProject(
    projectIdOrKey: string,
    taskId: string,
  ): Promise<{ project: Project; task: Task }> {
    const project = await this.resolveProject(projectIdOrKey);
    const task = await this.taskRepository.findOne({
      where: { id: taskId, project_id: project.id },
    });

    if (!task) {
      throw new NotFoundException('Không tìm thấy công việc trong dự án này!');
    }

    return { project, task };
  }

  private normalizeResourceType(value: string): CloudinaryResourceType {
    if (value === 'image' || value === 'video') {
      return value;
    }
    return 'raw';
  }

  private formatAttachment(attachment: TaskAttachment): TaskAttachmentResponse {
    return {
      id: attachment.id,
      taskId: attachment.task_id,
      userId: attachment.user_id,
      fileName: attachment.file_name,
      fileUrl: attachment.file_url,
      publicId: attachment.public_id,
      resourceType: this.normalizeResourceType(attachment.resource_type),
      mimeType: attachment.mime_type,
      fileSize: attachment.file_size,
      uploader: attachment.user
        ? {
            id: attachment.user.id,
            fullName: attachment.user.full_name,
            avatarUrl: attachment.user.avatar_url ?? null,
          }
        : null,
      createdAt: attachment.created_at,
    };
  }

  private hasDangerousExecutableSignature(buffer: Buffer): boolean {
    if (buffer.length < 2) return false;
    // Windows PE/MZ executable
    if (buffer[0] === 0x4d && buffer[1] === 0x5a) return true;
    // Linux ELF executable
    if (
      buffer.length >= 4 &&
      buffer[0] === 0x7f &&
      buffer[1] === 0x45 &&
      buffer[2] === 0x4c &&
      buffer[3] === 0x46
    ) {
      return true;
    }
    // Mach-O executables
    if (
      buffer.length >= 4 &&
      ((buffer[0] === 0xcf && buffer[1] === 0xfa && buffer[2] === 0xed && buffer[3] === 0xfe) ||
        (buffer[0] === 0xce && buffer[1] === 0xfa && buffer[2] === 0xed && buffer[3] === 0xfe))
    ) {
      return true;
    }
    return false;
  }

  private matchesExpectedMagicBytes(ext: string, buffer: Buffer): boolean {
    switch (ext) {
      case '.pdf':
        return buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
      case '.png':
        return (
          buffer.length >= 8 &&
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47
        );
      case '.jpg':
      case '.jpeg':
        return (
          buffer.length >= 3 &&
          buffer[0] === 0xff &&
          buffer[1] === 0xd8 &&
          buffer[2] === 0xff
        );
      case '.gif':
        return (
          buffer.length >= 6 &&
          (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
            buffer.subarray(0, 6).toString('ascii') === 'GIF89a')
        );
      case '.webp':
        return (
          buffer.length >= 12 &&
          buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case '.zip':
      case '.docx':
      case '.xlsx':
      case '.pptx':
        return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
      case '.doc':
      case '.xls':
      case '.ppt':
        return (
          buffer.length >= 4 &&
          buffer[0] === 0xd0 &&
          buffer[1] === 0xcf &&
          buffer[2] === 0x11 &&
          buffer[3] === 0xe0
        );
      default:
        return true;
    }
  }

  private validateFile(file: Express.Multer.File | undefined): string {
    if (!file || !file.buffer) {
      throw new BadRequestException('Vui lòng chọn tệp đính kèm để tải lên.');
    }

    if (file.size <= 0) {
      throw new BadRequestException('Tệp tải lên đang trống (0 bytes).');
    }

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new BadRequestException(
        'Kích thước tệp đính kèm vượt quá giới hạn tối đa 10 MB.',
      );
    }

    const normalizedName = normalizeMulterFileName(file.originalname);
    const ext = extname(normalizedName).toLowerCase();

    if (!ext || BLOCKED_ATTACHMENT_EXTENSIONS.has(ext) || !ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
      throw new BadRequestException(
        'Định dạng tệp không được hỗ trợ hoặc không an toàn. Chỉ chấp nhận ảnh (JPG, PNG, WEBP, GIF), tài liệu (PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, MD, CSV) và nén ZIP.',
      );
    }

    const mime = (file.mimetype || '').toLowerCase();
    const blockedMimes = new Set([
      'application/x-msdownload',
      'application/x-dosexec',
      'application/x-executable',
      'application/x-sh',
      'application/javascript',
      'text/javascript',
      'text/html',
      'image/svg+xml',
    ]);
    if (blockedMimes.has(mime)) {
      throw new BadRequestException('Loại nội dung tệp (MIME) không được phép tải lên!');
    }

    if (
      this.hasDangerousExecutableSignature(file.buffer) ||
      !this.matchesExpectedMagicBytes(ext, file.buffer)
    ) {
      throw new BadRequestException(
        'Nội dung tệp không khớp với phần mở rộng hoặc chứa định dạng không an toàn!',
      );
    }

    return normalizedName;
  }

  private async canModerateAttachments(project: Project, userId: string): Promise<boolean> {
    if (project.owner_id === userId) {
      return true;
    }

    const wsMember = await this.workspaceMemberRepository.findOne({
      where: { workspace_id: project.workspace_id, user_id: userId },
      relations: {
        roleEntity: {
          rolePermissions: {
            permission: true,
          },
        },
      },
    });

    if (wsMember) {
      const isWsOwner = wsMember.role === WorkspaceRole.OWNER;
      const isWsAdminRole = wsMember.roleEntity?.name?.toUpperCase() === 'ADMIN';
      const hasWsAdminPerm = wsMember.roleEntity?.rolePermissions?.some(
        (rp) => rp.permission?.code === 'WORKSPACE_ADMIN',
      );
      if (isWsOwner || isWsAdminRole || hasWsAdminPerm) {
        return true;
      }
    }

    const projMember = await this.projectMemberRepository.findOne({
      where: { project_id: project.id, user_id: userId },
      relations: { roleEntity: true },
    });

    if (projMember) {
      const isProjOwner =
        projMember.role === ProjectRole.OWNER ||
        projMember.roleEntity?.name?.toUpperCase() === 'OWNER';
      if (isProjOwner) {
        return true;
      }
    }

    return false;
  }

  async findByTask(
    projectIdOrKey: string,
    taskId: string,
  ): Promise<TaskAttachmentResponse[]> {
    const { task } = await this.resolveTaskInProject(projectIdOrKey, taskId);

    const attachments = await this.attachmentRepository.find({
      where: { task_id: task.id },
      relations: { user: true },
      order: { created_at: 'DESC' },
    });

    return attachments.map((item) => this.formatAttachment(item));
  }

  async findByTaskPaginated(
    projectIdOrKey: string,
    taskId: string,
    query?: PaginationQueryDto,
  ): Promise<PaginatedResult<TaskAttachmentResponse>> {
    const { task } = await this.resolveTaskInProject(projectIdOrKey, taskId);
    const { page, limit, skip } = normalizePagination(query, 20);

    const [attachments, total] = await this.attachmentRepository.findAndCount({
      where: { task_id: task.id },
      relations: { user: true },
      order: { created_at: 'DESC', id: 'DESC' },
      skip,
      take: limit,
    });

    return {
      data: attachments.map((item) => this.formatAttachment(item)),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async upload(
    projectIdOrKey: string,
    taskId: string,
    userId: string,
    file: Express.Multer.File,
  ): Promise<TaskAttachmentResponse> {
    const normalizedFileName = this.validateFile(file);
    const { project, task } = await this.resolveTaskInProject(projectIdOrKey, taskId);

    const uploaded = await this.cloudinaryService.uploadFile(
      { ...file, originalname: normalizedFileName },
      'tasko/attachments',
    );

    try {
      const entity = this.attachmentRepository.create({
        task_id: task.id,
        user_id: userId,
        file_name: normalizedFileName,
        file_url: uploaded.url,
        public_id: uploaded.publicId,
        resource_type: uploaded.resourceType,
        mime_type: (file.mimetype || 'application/octet-stream').slice(0, 120),
        file_size: file.size,
      });

      const saved = await this.attachmentRepository.save(entity);
      const withUploader = await this.attachmentRepository.findOne({
        where: { id: saved.id },
        relations: { user: true },
      });

      const formatted = this.formatAttachment(withUploader ?? saved);
      this.realtimeGateway?.emitToProject(project.id, 'attachment:updated', {
        taskId: task.id,
        attachmentId: formatted.id,
        action: 'uploaded',
        actorId: userId,
      });
      return formatted;
    } catch (dbError) {
      try {
        await this.cloudinaryService.deleteFile(
          uploaded.publicId,
          uploaded.resourceType,
        );
      } catch (cleanupError) {
        this.logger.warn(
          `Cleanup Cloudinary file failed (publicId=${uploaded.publicId}): ${cleanupError instanceof Error ? cleanupError.message : 'Unknown error'}`,
        );
      }
      throw dbError;
    }
  }

  async remove(
    projectIdOrKey: string,
    taskId: string,
    attachmentId: string,
    userId: string,
  ): Promise<{ deleted: true; id: string }> {
    const { project, task } = await this.resolveTaskInProject(projectIdOrKey, taskId);

    const attachment = await this.attachmentRepository.findOne({
      where: { id: attachmentId, task_id: task.id },
    });

    if (!attachment) {
      throw new NotFoundException('Không tìm thấy tệp đính kèm trong công việc này!');
    }

    if (attachment.user_id !== userId) {
      const canModerate = await this.canModerateAttachments(project, userId);
      if (!canModerate) {
        throw new ForbiddenException('Bạn không có quyền xóa tệp đính kèm này');
      }
    }

    const publicId = attachment.public_id;
    const resourceType = this.normalizeResourceType(attachment.resource_type);

    await this.attachmentRepository.remove(attachment);

    if (publicId) {
      try {
        await this.cloudinaryService.deleteFile(publicId, resourceType);
      } catch (err) {
        this.logger.warn(
          `Xóa tệp trên Cloudinary thất bại (publicId=${publicId}, attachmentId=${attachmentId}): ${err instanceof Error ? err.message : 'Unknown error'}`,
        );
      }
    }

    this.realtimeGateway?.emitToProject(project.id, 'attachment:updated', {
      taskId: task.id,
      attachmentId,
      action: 'deleted',
      actorId: userId,
    });

    return { deleted: true, id: attachmentId };
  }
}
