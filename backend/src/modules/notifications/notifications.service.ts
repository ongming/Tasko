import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Between, In, Repository } from 'typeorm';
import {
  Notification,
  NotificationDataPayload,
  NotificationType,
} from './entities/notification.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { StatusCategory } from '../projects/entities/status.entity.js';
import { MAIL_SERVICE, type IMailService } from '../mail/interfaces/mail-service.interface.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { GetNotificationsQueryDto } from './dto/get-notifications-query.dto.js';
import {
  buildPaginationMeta,
  normalizePagination,
  type PaginatedResult,
  type PaginationMeta,
} from '../../common/dto/pagination-query.dto.js';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType | string;
  title: string;
  message: string;
  data?: NotificationDataPayload | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
    @Optional()
    @InjectRepository(Task)
    private readonly taskRepository?: Repository<Task>,
    @Optional()
    @Inject(MAIL_SERVICE)
    private readonly mailService?: IMailService,
    @Optional()
    private readonly configService?: ConfigService,
    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
  ) {}

  async getNotifications(userId: string, unreadOnly = false) {
    const where: Record<string, any> = { userId };
    if (unreadOnly) {
      where.isRead = false;
    }

    const [items, unreadCount] = await Promise.all([
      this.notificationRepository.find({
        where,
        order: { createdAt: 'DESC' },
        take: 40,
      }),
      this.notificationRepository.count({
        where: { userId, isRead: false },
      }),
    ]);

    return { items, unreadCount };
  }

  async getNotificationsPaginated(
    userId: string,
    query?: GetNotificationsQueryDto,
  ): Promise<PaginatedResult<Notification, PaginationMeta & { unreadCount: number }>> {
    const { page, limit, skip } = normalizePagination(query, 20);
    const where: Record<string, any> = { userId };
    if (query?.unreadOnly === 'true') {
      where.isRead = false;
    }

    const [[items, total], unreadCount] = await Promise.all([
      this.notificationRepository.findAndCount({
        where,
        order: { createdAt: 'DESC', id: 'DESC' },
        skip,
        take: limit,
      }),
      this.notificationRepository.count({
        where: { userId, isRead: false },
      }),
    ]);

    return {
      data: items,
      meta: {
        ...buildPaginationMeta(total, page, limit),
        unreadCount,
      },
    };
  }

  async createNotification(input: CreateNotificationInput): Promise<Notification> {
    const entity = this.notificationRepository.create({
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      data: input.data ?? null,
      isRead: false,
    });
    const saved = await this.notificationRepository.save(entity);
    this.realtimeGateway?.emitToUser(input.userId, 'notification:new', {
      notification: saved,
    });
    return saved;
  }

  async markAsRead(userId: string, id: string): Promise<Notification> {
    const notification = await this.notificationRepository.findOne({
      where: { id, userId },
    });
    if (!notification) {
      throw new NotFoundException('Không tìm thấy thông báo!');
    }
    if (!notification.isRead) {
      notification.isRead = true;
      return this.notificationRepository.save(notification);
    }
    return notification;
  }

  async markAllAsRead(userId: string): Promise<{ success: boolean }> {
    await this.notificationRepository.update(
      { userId, isRead: false },
      { isRead: true },
    );
    return { success: true };
  }

  /**
   * Cron job chạy 07:00 sáng mỗi ngày (giờ VN) để nhắc task quá hạn, đến hạn hôm nay hoặc ngày mai
   */
  @Cron('0 7 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async checkAndNotifyDueSoonTasks(options?: { force?: boolean; userId?: string }): Promise<{
    checkedCount: number;
    notifiedCount: number;
    emailedUsers: number;
    failedEmails: number;
    errors: string[];
  }> {
    if (!this.taskRepository) {
      return {
        checkedCount: 0,
        notifiedCount: 0,
        emailedUsers: 0,
        failedEmails: 0,
        errors: [],
      };
    }

    const force = Boolean(options?.force);

    // Tính ngày hôm nay và ngày mai theo UTC+7
    const vnOffsetMs = 7 * 60 * 60 * 1000;
    const nowVn = new Date(Date.now() + vnOffsetMs);
    const todayKey = nowVn.toISOString().split('T')[0];

    const tomorrowVn = new Date(nowVn.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowKey = tomorrowVn.toISOString().split('T')[0];

    const todayStartUtc = new Date(`${todayKey}T00:00:00.000+07:00`);
    const tomorrowEndUtc = new Date(`${tomorrowKey}T23:59:59.999+07:00`);

    const qb = this.taskRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.status', 'status')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .innerJoinAndSelect('task.project', 'project')
      .leftJoinAndSelect('project.workspace', 'workspace')
      .where('task.due_date IS NOT NULL')
      .andWhere('task.due_date <= :end', { end: tomorrowEndUtc })
      .andWhere('task.assignee_id IS NOT NULL')
      .andWhere('project.deleted_at IS NULL')
      .andWhere('status.category != :done', { done: StatusCategory.DONE });

    if (options?.userId) {
      qb.andWhere('task.assignee_id = :userId', { userId: options.userId });
    }

    const tasks = await qb.getMany();

    if (tasks.length === 0) {
      return {
        checkedCount: 0,
        notifiedCount: 0,
        emailedUsers: 0,
        failedEmails: 0,
        errors: [],
      };
    }

    // Lấy các thông báo DUE_SOON đã tạo hôm nay lọc theo userId để tránh gửi trùng & không quét toàn hệ thống
    const endOfTodayUtc = new Date(`${todayKey}T23:59:59.999+07:00`);
    const assigneeIds = Array.from(
      new Set(tasks.map((t) => t.assignee_id).filter((id): id is string => Boolean(id))),
    );
    const existingWhere: Record<string, any> = {
      type: NotificationType.DUE_SOON,
      createdAt: Between(todayStartUtc, endOfTodayUtc),
    };
    if (options?.userId) {
      existingWhere.userId = options.userId;
    } else if (assigneeIds.length > 0) {
      existingWhere.userId = In(assigneeIds);
    }

    const existingToday = await this.notificationRepository.find({
      where: existingWhere,
    });
    const sentSet = new Set(
      existingToday
        .filter((n) => n.data?.taskId && n.data?.remindDate === todayKey)
        .map((n) => `${n.userId}:${n.data!.taskId}`),
    );

    const rawFrontendUrl =
      this.configService?.get<string>('FRONTEND_URL', 'http://localhost:5173') ||
      'http://localhost:5173';
    const frontendUrl =
      rawFrontendUrl.split(',')[0]?.trim().replace(/\/+$/, '') ||
      'http://localhost:5173';

    const digestMap = new Map<
      string,
      {
        email: string;
        name: string;
        items: Array<{
          taskKey: string;
          title: string;
          projectName: string;
          dueDateLabel: string;
          url?: string;
        }>;
      }
    >();

    let notifiedCount = 0;

    for (const t of tasks) {
      if (!t.assignee_id || !t.assignee) continue;
      const dedupKey = `${t.assignee_id}:${t.id}`;
      const alreadySentToday = sentSet.has(dedupKey);
      if (alreadySentToday && !force) continue;

      const workspaceSlug = t.project?.workspace?.slug;
      const projectKey = t.project?.key;
      const dueVnKey = t.due_date
        ? new Date(new Date(t.due_date).getTime() + vnOffsetMs).toISOString().split('T')[0]
        : tomorrowKey;
      const isOverdue = dueVnKey < todayKey;
      const isDueToday = dueVnKey === todayKey;

      if (!alreadySentToday) {
        await this.createNotification({
          userId: t.assignee_id,
          type: NotificationType.DUE_SOON,
          title: isOverdue
            ? `Quá hạn: ${t.task_key}`
            : isDueToday
              ? `Đến hạn hôm nay: ${t.task_key}`
              : `Sắp hết hạn: ${t.task_key}`,
          message: isOverdue
            ? `Công việc "${t.title}" đã quá hạn (${dueVnKey}).`
            : isDueToday
              ? `Công việc "${t.title}" sẽ hết hạn trong hôm nay (${todayKey}).`
              : `Công việc "${t.title}" sẽ đến hạn vào ngày mai (${tomorrowKey}).`,
          data: {
            workspaceSlug,
            projectId: t.project_id,
            projectKey,
            taskId: t.id,
            taskKey: t.task_key,
            remindDate: todayKey,
          },
        });
        notifiedCount++;
      }

      if (t.assignee.email) {
        const entry = digestMap.get(t.assignee_id) ?? {
          email: t.assignee.email,
          name: t.assignee.full_name || t.assignee.email,
          items: [],
        };
        const taskUrl =
          workspaceSlug && projectKey
            ? `${frontendUrl}/${workspaceSlug}/${projectKey}/board?taskId=${t.id}`
            : undefined;
        entry.items.push({
          taskKey: t.task_key,
          title: t.title,
          projectName: t.project?.name || projectKey || 'Dự án',
          dueDateLabel: isOverdue
            ? `Quá hạn (${dueVnKey})`
            : isDueToday
              ? `Hôm nay (${todayKey})`
              : `Ngày mai (${tomorrowKey})`,
          url: taskUrl,
        });
        digestMap.set(t.assignee_id, entry);
      }
    }

    let emailedUsers = 0;
    let failedEmails = 0;
    const errors: string[] = [];

    if (this.mailService && digestMap.size > 0) {
      for (const digest of digestMap.values()) {
        const result = await this.mailService.sendDueSoonDigestEmail(
          digest.email,
          digest.name,
          digest.items,
        );
        if (result?.sent !== false) {
          emailedUsers++;
        } else {
          failedEmails++;
          if (result.error) {
            errors.push(`${digest.email}: ${result.error}`);
          }
        }
      }
    }

    this.logger.log(
      `Kiểm tra nhắc hạn (${todayKey}..${tomorrowKey}): ${tasks.length} task, tạo ${notifiedCount} thông báo, gửi ${emailedUsers} email thành công, ${failedEmails} lỗi.`,
    );

    return {
      checkedCount: tasks.length,
      notifiedCount,
      emailedUsers,
      failedEmails,
      errors,
    };
  }

  /**
   * Tạo thông báo chuông + gửi email khi giao công việc cho thành viên khác
   */
  async notifyTaskAssigned(taskId: string, actorUserId: string): Promise<void> {
    if (!this.taskRepository) return;

    const task = await this.taskRepository.findOne({
      where: { id: taskId },
      relations: {
        assignee: true,
        project: { workspace: true },
      },
    });
    if (!task || !task.assignee_id || task.assignee_id === actorUserId) return;
    if (!task.project || task.project.deleted_at) return;

    const workspaceSlug = task.project?.workspace?.slug;
    const projectKey = task.project?.key;

    await this.createNotification({
      userId: task.assignee_id,
      type: NotificationType.ASSIGNED,
      title: `Được giao việc: ${task.task_key}`,
      message: `Bạn vừa được giao công việc "${task.title}".`,
      data: {
        workspaceSlug,
        projectId: task.project_id,
        projectKey,
        taskId: task.id,
        taskKey: task.task_key,
      },
    });

    if (this.mailService && task.assignee?.email) {
      const rawFrontendUrl =
        this.configService?.get<string>('FRONTEND_URL', 'http://localhost:5173') ||
        'http://localhost:5173';
      const frontendUrl =
        rawFrontendUrl.split(',')[0]?.trim().replace(/\/+$/, '') ||
        'http://localhost:5173';
      const url =
        workspaceSlug && projectKey
          ? `${frontendUrl}/${workspaceSlug}/${projectKey}/board?taskId=${task.id}`
          : undefined;
      const vnOffsetMs = 7 * 60 * 60 * 1000;
      const dueDateLabel = task.due_date
        ? new Date(new Date(task.due_date).getTime() + vnOffsetMs).toISOString().split('T')[0]
        : undefined;

      await this.mailService.sendTaskAssignedEmail({
        to: task.assignee.email,
        assigneeName: task.assignee.full_name || task.assignee.email,
        taskKey: task.task_key,
        title: task.title,
        projectName: task.project?.name || projectKey || 'Dự án',
        dueDateLabel,
        url,
      });
    }
  }
}
