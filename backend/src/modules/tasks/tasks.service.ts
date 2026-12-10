import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, IsNull, type EntityManager } from 'typeorm';
import { Task, TaskPriority } from './entities/task.entity.js';
import { Status, StatusCategory } from '../projects/entities/status.entity.js';
import { WorkType } from '../projects/entities/work-type.entity.js';
import { Project, ProjectMethodology } from '../projects/entities/project.entity.js';
import { ProjectMember, ProjectRole } from '../projects/entities/project-member.entity.js';
import { CustomField, CustomFieldType } from '../projects/entities/custom-field.entity.js';
import { CustomFieldValue } from './entities/custom-field-value.entity.js';
import { WorkflowTransition } from '../projects/entities/workflow-transition.entity.js';
import { Workflow } from '../projects/entities/workflow.entity.js';
import { Label } from '../projects/entities/label.entity.js';
import { TaskLabel } from '../projects/entities/task-label.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { WorkspaceRole } from '../workspaces/enums/workspace-role.enum.js';
import { Sprint, SprintStatus } from '../sprints/entities/sprint.entity.js';
import { CreateTaskDto, UpdateTaskDto, MoveTaskDto, TaskQueryDto } from './dto/task.dto.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  buildPaginationMeta,
  normalizePagination,
  type PaginatedResult,
} from '../../common/dto/pagination-query.dto.js';
import { NotificationType } from '../notifications/entities/notification.entity.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { ProjectAccessResolver } from '../rbac/project-access-resolver.service.js';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,
    @InjectRepository(Status)
    private readonly statusRepository: Repository<Status>,
    @InjectRepository(WorkType)
    private readonly workTypeRepository: Repository<WorkType>,
    @InjectRepository(Project)
    private readonly projectRepository: Repository<Project>,
    @InjectRepository(CustomField)
    private readonly customFieldRepository: Repository<CustomField>,
    @InjectRepository(CustomFieldValue)
    private readonly customFieldValueRepository: Repository<CustomFieldValue>,
    @InjectRepository(WorkflowTransition)
    private readonly workflowTransitionRepository: Repository<WorkflowTransition>,
    @Optional()
    @InjectRepository(Workflow)
    private readonly workflowRepository?: Repository<Workflow>,
    @Optional()
    @InjectRepository(Label)
    private readonly labelRepository?: Repository<Label>,
    @Optional()
    @InjectRepository(TaskLabel)
    private readonly taskLabelRepository?: Repository<TaskLabel>,
    @Optional()
    @InjectRepository(ProjectMember)
    private readonly projectMemberRepository?: Repository<ProjectMember>,
    @Optional()
    @InjectRepository(WorkspaceMember)
    private readonly workspaceMemberRepository?: Repository<WorkspaceMember>,
    @Optional()
    private readonly notificationsService?: NotificationsService,
    @Optional()
    private readonly realtimeGateway?: RealtimeGateway,
    @Optional()
    @InjectRepository(Sprint)
    private readonly sprintRepository?: Repository<Sprint>,
    @Optional()
    private readonly projectAccessResolver?: ProjectAccessResolver,
  ) {}

  private isUuid(val: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
  }

  private async findProjectEntity(identifier: string): Promise<Project | null> {
    if (!identifier?.trim()) return null;
    if (this.projectAccessResolver) {
      return this.projectAccessResolver.resolveProject(identifier);
    }
    if (this.isUuid(identifier)) {
      return this.projectRepository.findOne({ where: { id: identifier } });
    }
    return this.projectRepository.findOne({ where: { key: identifier.toUpperCase() } });
  }

  private async assertTaskInProject(task: Task, projectIdentifier?: string): Promise<void> {
    if (!projectIdentifier || task.project_id === projectIdentifier) return;
    const project = await this.findProjectEntity(projectIdentifier);
    if (!project || task.project_id !== project.id) {
      throw new NotFoundException('Công việc không tồn tại trong dự án này!');
    }
  }

  private async resolveProjectNavContext(
    projectId: string,
    knownProject?: Project | null,
  ): Promise<{ projectKey?: string; workspaceSlug?: string }> {
    let projectKey = knownProject?.key;
    let workspaceSlug = knownProject?.workspace?.slug;
    if (!projectKey || !workspaceSlug) {
      const projWithWs = await this.projectRepository
        .findOne({
          where: { id: projectId },
          relations: { workspace: true },
        })
        .catch(() => null);
      projectKey = projectKey || projWithWs?.key;
      workspaceSlug = workspaceSlug || projWithWs?.workspace?.slug;
    }
    return { projectKey, workspaceSlug };
  }

  private async runInTransaction<T>(
    work: (manager: EntityManager | null) => Promise<T>,
  ): Promise<T> {
    const manager = this.taskRepository.manager;
    if (manager && 'transaction' in manager && typeof manager.transaction === 'function') {
      return manager.transaction((txManager) => work(txManager));
    }
    return work(null);
  }

  private assertValidDateRange(
    startDate: Date | null | undefined,
    dueDate: Date | null | undefined,
  ): void {
    if (!startDate || !dueDate) return;
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(dueDate.getTime())) {
      throw new BadRequestException('Ngày bắt đầu hoặc ngày hết hạn không hợp lệ!');
    }
    if (dueDate.getTime() < startDate.getTime()) {
      throw new BadRequestException(
        'Ngày hết hạn (dueDate) không được nhỏ hơn ngày bắt đầu (startDate)!',
      );
    }
  }

  private async allocateTaskSequence(
    manager: EntityManager | null,
    projectId: string,
  ): Promise<number> {
    if (manager && typeof manager.query === 'function') {
      const rawResult = await manager.query(
        `UPDATE "projects" SET "task_sequence" = "task_sequence" + 1 WHERE "id" = $1 RETURNING "task_sequence"`,
        [projectId],
      );
      const rows = Array.isArray(rawResult) && Array.isArray(rawResult[0]) ? rawResult[0] : rawResult;
      const seq = Number((rows as Array<{ task_sequence?: string | number }>)?.[0]?.task_sequence);
      if (Number.isFinite(seq) && seq >= 1) {
        return seq;
      }
      throw new NotFoundException('Dự án không tồn tại!');
    }

    // Fallback cho unit test mock không có EntityManager Transaction
    const count = await this.taskRepository.count({
      where: { project_id: projectId },
      withDeleted: true,
    });
    return count + 1;
  }

  private async checkWipLimit(
    project: Project | null,
    toStatus: Status,
    sprintId?: string | null,
    options?: {
      isModule?: boolean;
      isSubtask?: boolean;
      excludeTaskId?: string;
    },
  ): Promise<void> {
    // Module và Subtask không tính vào giới hạn WIP của cột Board
    if (options?.isModule || options?.isSubtask) {
      return;
    }
    if (toStatus.wipLimit === null || toStatus.wipLimit === undefined) {
      return;
    }
    if (project?.methodology === ProjectMethodology.SCRUM) {
      return;
    }

    const projectId = project?.id || toStatus.project_id;
    let currentCount: number;

    const qb =
      typeof this.taskRepository.createQueryBuilder === 'function'
        ? this.taskRepository.createQueryBuilder('task')
        : null;

    if (qb && typeof qb.leftJoin === 'function' && typeof qb.getCount === 'function') {
      qb.leftJoin('task.type', 'workType')
        .where('task.project_id = :projectId', { projectId })
        .andWhere('task.status_id = :statusId', { statusId: toStatus.id })
        .andWhere('task.parent_task_id IS NULL')
        .andWhere('(workType.is_module IS NULL OR workType.is_module = false)');

      if (options?.excludeTaskId) {
        qb.andWhere('task.id != :excludeTaskId', { excludeTaskId: options.excludeTaskId });
      }

      if (project?.methodology === ProjectMethodology.SCRUMBAN) {
        if (sprintId) {
          qb.andWhere('task.sprint_id = :sprintId', { sprintId });
        } else {
          qb.andWhere('task.sprint_id IS NULL');
        }
      }

      currentCount = await qb.getCount();
    } else {
      // Fallback cho unit test mock tối giản chưa khai báo leftJoin/getCount
      const whereClause: Record<string, any> = {
        project_id: projectId,
        status_id: toStatus.id,
      };
      if (project?.methodology === ProjectMethodology.SCRUMBAN) {
        whereClause.sprint_id = sprintId ? sprintId : IsNull();
      }
      currentCount = await this.taskRepository.count({
        where: whereClause,
      });
    }

    if (currentCount >= toStatus.wipLimit) {
      throw new BadRequestException(
        `Cột '${toStatus.name}' đã đạt giới hạn tối đa (WIP Limit: ${toStatus.wipLimit})`,
      );
    }
  }

  private async assertSprintInProject(
    projectOrId: Project | string,
    sprintId: string,
  ): Promise<void> {
    const project =
      typeof projectOrId === 'string'
        ? await this.projectRepository.findOne({ where: { id: projectOrId } })
        : projectOrId;

    if (project?.methodology === ProjectMethodology.KANBAN) {
      throw new BadRequestException(
        'Dự án Kanban không hỗ trợ gán công việc vào Sprint!',
      );
    }

    const projectId = typeof projectOrId === 'string' ? projectOrId : projectOrId.id;
    if (!this.sprintRepository) return;

    const sprint = await this.sprintRepository.findOne({
      where: { id: sprintId, project_id: projectId },
    });
    if (!sprint) {
      throw new BadRequestException('Sprint không tồn tại trong dự án này!');
    }
    if (sprint.status === SprintStatus.COMPLETED) {
      throw new BadRequestException(
        'Không thể gán công việc vào Sprint đã hoàn thành (COMPLETED)!',
      );
    }
  }

  private async assertAssigneeInProject(
    projectIdOrEntity: string | Project,
    assigneeId: string,
  ): Promise<void> {
    if (!this.projectMemberRepository) return;

    const projectId =
      typeof projectIdOrEntity === 'string' ? projectIdOrEntity : projectIdOrEntity.id;

    const member = await this.projectMemberRepository.findOne({
      where: { project_id: projectId, user_id: assigneeId },
    });
    if (member) return;

    const project =
      typeof projectIdOrEntity === 'string'
        ? await this.projectRepository.findOne({ where: { id: projectId } })
        : projectIdOrEntity;

    if (project?.owner_id === assigneeId) return;

    if (this.workspaceMemberRepository && project?.workspace_id) {
      const wsMember = await this.workspaceMemberRepository.findOne({
        where: { workspace_id: project.workspace_id, user_id: assigneeId },
      });
      if (
        wsMember &&
        (wsMember.role === WorkspaceRole.OWNER || wsMember.role === WorkspaceRole.ADMIN)
      ) {
        return;
      }
    }

    throw new BadRequestException('Người phụ trách không thuộc thành viên của dự án này!');
  }

  private isEmptyCustomFieldValue(val: unknown): boolean {
    if (val === undefined || val === null) return true;
    if (typeof val === 'string' && val.trim() === '') return true;
    return false;
  }

  private validateSingleCustomFieldValue(cf: CustomField, val: unknown): void {
    if (this.isEmptyCustomFieldValue(val)) return;

    switch (cf.fieldType) {
      case CustomFieldType.NUMBER: {
        const isValidNum =
          (typeof val === 'number' && Number.isFinite(val)) ||
          (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val)));
        if (!isValidNum) {
          throw new BadRequestException(
            `Giá trị trường '${cf.name}' phải là số hợp lệ (NUMBER)!`,
          );
        }
        break;
      }
      case CustomFieldType.DATE: {
        const isValidDate =
          val instanceof Date
            ? !Number.isNaN(val.getTime())
            : typeof val === 'string' && !Number.isNaN(Date.parse(val));
        if (!isValidDate) {
          throw new BadRequestException(
            `Giá trị trường '${cf.name}' phải là định dạng ngày hợp lệ (DATE)!`,
          );
        }
        break;
      }
      case CustomFieldType.SELECT: {
        const options = Array.isArray(cf.options) ? cf.options : [];
        if (typeof val !== 'string' || !options.includes(val)) {
          throw new BadRequestException(
            `Giá trị trường '${cf.name}' không nằm trong danh sách lựa chọn hợp lệ (SELECT)!`,
          );
        }
        break;
      }
      default:
        break;
    }
  }

  private async validateCustomFields(
    projectId: string,
    providedCustomFields: { customFieldId: string; value: any }[] | undefined,
    options: { enforceAllRequired: boolean },
  ): Promise<void> {
    const provided = providedCustomFields || [];
    if (!options.enforceAllRequired && provided.length === 0) {
      return;
    }

    const projectFields = await this.customFieldRepository.find({
      where: { projectId },
    });
    const fieldById = new Map(projectFields.map((f) => [f.id, f]));

    // 1. Kiểm tra toàn bộ customFieldId gửi lên đều thuộc dự án & đúng kiểu dữ liệu
    for (const item of provided) {
      const def = fieldById.get(item.customFieldId);
      if (!def) {
        throw new BadRequestException(
          `Trường tùy chỉnh (${item.customFieldId}) không thuộc dự án này!`,
        );
      }
      if (def.isRequired && this.isEmptyCustomFieldValue(item.value)) {
        throw new BadRequestException(`Trường bắt buộc '${def.name}' không được để trống!`);
      }
      this.validateSingleCustomFieldValue(def, item.value);
    }

    // 2. Khi tạo mới: bắt buộc cung cấp đủ mọi trường isRequired của dự án
    if (options.enforceAllRequired) {
      for (const cf of projectFields) {
        if (!cf.isRequired) continue;
        const matched = provided.find((f) => f.customFieldId === cf.id);
        if (!matched || this.isEmptyCustomFieldValue(matched.value)) {
          throw new BadRequestException(`Trường bắt buộc '${cf.name}' không được để trống!`);
        }
      }
    }
  }

  private async getWorkflowConfiguredStatusIds(workflowId: string | null | undefined): Promise<Set<string> | null> {
    if (!workflowId) return null;
    const transitions = await this.workflowTransitionRepository.find({
      where: { workflowId },
    });
    if (!transitions || transitions.length === 0) {
      return null;
    }
    const statusIds = new Set<string>();
    for (const t of transitions) {
      statusIds.add(t.fromStatusId);
      statusIds.add(t.toStatusId);
    }
    return statusIds;
  }

  private async validateWorkflowTransition(
    projectId: string,
    fromStatus: Status | null | undefined,
    toStatus: Status,
    workType?: WorkType | null,
  ): Promise<void> {
    let workflowId = workType?.workflowId || null;

    if (!workflowId && this.workflowRepository) {
      const projectWorkflow = await this.workflowRepository.findOne({
        where: { projectId },
        order: { createdAt: 'ASC' },
      });
      workflowId = projectWorkflow?.id || null;
    }

    if (!workflowId) return;

    const fromStatusId = fromStatus?.id;
    if (!fromStatusId) return;

    // Khi workflow chưa có bất kỳ mũi tên quy trình nào (0 transitions),
    // coi như chưa áp đặt ràng buộc luồng và cho phép chuyển tự do mặc định.
    if (typeof this.workflowTransitionRepository.count === 'function') {
      const configuredCount = await this.workflowTransitionRepository.count({
        where: { workflowId },
      });
      if (configuredCount === 0) {
        return;
      }
    }

    const transition = await this.workflowTransitionRepository.findOne({
      where: {
        workflowId,
        fromStatusId,
        toStatusId: toStatus.id,
      },
    });

    if (!transition) {
      // Workflow nghiêm ngặt: chặn cứng (400 Bad Request) cho mọi chuyển trạng thái không có trong ma trận
      throw new BadRequestException(
        `Không thể chuyển trạng thái từ '${fromStatus?.name || 'Hiện tại'}' sang '${toStatus.name}' theo quy trình của dự án`,
      );
    }
  }

  private async syncTaskLabels(
    taskId: string,
    projectId: string,
    labelIds: string[],
    manager?: EntityManager | null,
  ): Promise<void> {
    if (!this.taskLabelRepository || !this.labelRepository) return;

    const uniqueIds = Array.from(new Set(labelIds.filter(Boolean)));
    if (uniqueIds.length > 0) {
      const validLabels = manager
        ? await manager.find(Label, { where: { id: In(uniqueIds), projectId } })
        : await this.labelRepository.find({
            where: { id: In(uniqueIds), projectId },
          });
      if (validLabels.length !== uniqueIds.length) {
        throw new BadRequestException('Một hoặc nhiều nhãn không thuộc về dự án này!');
      }
    }

    if (manager) {
      await manager.delete(TaskLabel, { taskId });
      if (uniqueIds.length > 0) {
        const rows = uniqueIds.map((labelId) => manager.create(TaskLabel, { taskId, labelId }));
        await manager.save(TaskLabel, rows);
      }
    } else {
      await this.taskLabelRepository.delete({ taskId });
      if (uniqueIds.length > 0) {
        const rows = uniqueIds.map((labelId) =>
          this.taskLabelRepository!.create({ taskId, labelId }),
        );
        await this.taskLabelRepository.save(rows);
      }
    }
  }

  private buildTasksQueryBuilder(projectId: string, query?: TaskQueryDto) {
    const qb = this.taskRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.status', 'status')
      .leftJoinAndSelect('task.type', 'type')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .leftJoinAndSelect('task.reporter', 'reporter')
      .leftJoinAndSelect('task.sprint', 'sprint')
      .leftJoinAndSelect('task.parentTask', 'parentTask')
      .leftJoinAndSelect('task.moduleTask', 'moduleTask')
      .where('task.project_id = :projectId', { projectId });

    // 1. Tìm kiếm (Search theo title hoặc task_key)
    if (query?.search?.trim()) {
      const s = `%${query.search.trim()}%`;
      qb.andWhere('(task.title ILIKE :search OR task.task_key ILIKE :search)', { search: s });
    }

    // 2. Lọc theo sprintId / isBacklog
    if (
      query?.isBacklog === true ||
      query?.isBacklog === 'true' ||
      query?.sprintId === 'backlog' ||
      query?.sprintId === 'null'
    ) {
      qb.andWhere('task.sprint_id IS NULL')
        .andWhere('status.category != :doneCategory', { doneCategory: StatusCategory.DONE })
        .andWhere('task.parent_task_id IS NULL')
        .andWhere('(type.is_module IS NULL OR type.is_module = false)');
    } else if (query?.sprintId) {
      qb.andWhere('task.sprint_id = :sprintId', { sprintId: query.sprintId });
    }

    // 2b. Loại bỏ Module nếu được yêu cầu (ví dụ ListView / thống kê thực thi)
    if (query?.excludeModules === true || query?.excludeModules === 'true') {
      qb.andWhere('(type.is_module IS NULL OR type.is_module = false)');
    }

    // 3. Lọc theo statusId
    if (query?.statusId) {
      qb.andWhere('task.status_id = :statusId', { statusId: query.statusId });
    }

    // 4. Lọc theo workTypeId
    if (query?.workTypeId) {
      qb.andWhere('task.type_id = :workTypeId', { workTypeId: query.workTypeId });
    }

    // 4b. Lọc theo moduleId
    if (query?.moduleId) {
      if (query.moduleId === 'none' || query.moduleId === 'null') {
        qb.andWhere('task.module_id IS NULL');
      } else {
        qb.andWhere('task.module_id = :moduleId', { moduleId: query.moduleId });
      }
    }

    // 5. Lọc theo assigneeId
    if (query?.assigneeId) {
      if (query.assigneeId === 'unassigned') {
        qb.andWhere('task.assignee_id IS NULL');
      } else {
        qb.andWhere('task.assignee_id = :assigneeId', { assigneeId: query.assigneeId });
      }
    }

    // 6. Lọc theo priority
    if (query?.priority) {
      qb.andWhere('task.priority = :priority', { priority: query.priority });
    }

    // 6b. Lọc theo labelId
    if (query?.labelId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM task_labels tl WHERE tl.task_id = task.id AND tl.label_id = :labelId)',
        { labelId: query.labelId },
      );
    }

    // 7. Sắp xếp (Sort)
    const sortOrder = query?.sortOrder?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    if (query?.sortBy === 'dueDate') {
      qb.orderBy('task.due_date', sortOrder).addOrderBy('task.position', 'ASC');
    } else if (query?.sortBy === 'priority') {
      qb.orderBy('task.priority', sortOrder).addOrderBy('task.position', 'ASC');
    } else if (query?.sortBy === 'createdAt') {
      qb.orderBy('task.created_at', sortOrder);
    } else {
      qb.orderBy('task.position', sortOrder).addOrderBy('task.created_at', 'ASC');
    }

    return qb;
  }

  private async formatTasksResult(tasks: Task[]) {
    // Lấy custom fields cho từng task
    const taskIds = tasks.map((t) => t.id);
    let allCustomFieldValues: CustomFieldValue[] = [];
    if (taskIds.length > 0) {
      allCustomFieldValues = await this.customFieldValueRepository
        .createQueryBuilder('cfv')
        .leftJoinAndSelect('cfv.customField', 'cf')
        .where('cfv.task_id IN (:...taskIds)', { taskIds })
        .getMany();
    }

    const cfMap = new Map<
      string,
      Array<{
        id: string;
        customFieldId: string;
        name?: string;
        fieldType?: string;
        options?: string[] | null;
        isRequired?: boolean;
        value: any;
      }>
    >();
    for (const cfv of allCustomFieldValues) {
      const arr = cfMap.get(cfv.taskId) || [];
      arr.push({
        id: cfv.id,
        customFieldId: cfv.customFieldId,
        name: cfv.customField?.name,
        fieldType: cfv.customField?.fieldType,
        options: cfv.customField?.options,
        isRequired: cfv.customField?.isRequired,
        value: cfv.value,
      });
      cfMap.set(cfv.taskId, arr);
    }

    // Lấy danh sách labels cho từng task
    const labelMap = new Map<string, Array<{ id: string; name: string; color: string }>>();
    if (taskIds.length > 0 && this.taskLabelRepository) {
      const taskLabelRows = await this.taskLabelRepository
        .createQueryBuilder('tl')
        .leftJoinAndSelect('tl.label', 'lbl')
        .where('tl.task_id IN (:...taskIds)', { taskIds })
        .getMany();
      for (const row of taskLabelRows) {
        if (!row.label) continue;
        const arr = labelMap.get(row.taskId) || [];
        arr.push({
          id: row.label.id,
          name: row.label.name,
          color: row.label.color,
        });
        labelMap.set(row.taskId, arr);
      }
    }

    return tasks.map((t) => ({
      id: t.id,
      projectId: t.project_id,
      sprintId: t.sprint_id,
      sprint: t.sprint ? { id: t.sprint.id, name: t.sprint.name, status: t.sprint.status } : null,
      taskKey: t.task_key,
      title: t.title,
      description: t.description,
      typeId: t.type_id,
      type: t.type
        ? {
            id: t.type.id,
            name: t.type.name,
            icon: t.type.icon,
            color: t.type.color,
            isModule: Boolean(t.type.isModule),
          }
        : null,
      statusId: t.status_id,
      status: t.status ? { id: t.status.id, name: t.status.name, category: t.status.category, color: t.status.color } : null,
      storyPoints: t.story_points,
      priority: t.priority,
      assigneeId: t.assignee_id,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.full_name, avatarUrl: t.assignee.avatar_url } : null,
      reporterId: t.reporter_id,
      reporter: t.reporter ? { id: t.reporter.id, name: t.reporter.full_name, avatarUrl: t.reporter.avatar_url } : null,
      position: t.position,
      parentTaskId: t.parent_task_id,
      parentTask: t.parentTask ? { id: t.parentTask.id, taskKey: t.parentTask.task_key, title: t.parentTask.title } : null,
      moduleId: t.module_id,
      module: t.moduleTask
        ? { id: t.moduleTask.id, taskKey: t.moduleTask.task_key, title: t.moduleTask.title }
        : null,
      estimatedHours: t.estimated_hours ? Number(t.estimated_hours) : null,
      startDate: t.start_date,
      dueDate: t.due_date,
      completedAt: t.completed_at ?? null,
      customFields: cfMap.get(t.id) || [],
      labels: labelMap.get(t.id) || [],
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    }));
  }

  async getTasks(identifier: string, query?: TaskQueryDto) {
    const project = await this.findProjectEntity(identifier);
    if (!project) {
      throw new NotFoundException('Dự án không tồn tại!');
    }

    const qb = this.buildTasksQueryBuilder(project.id, query);
    const tasks = await qb.getMany();
    return this.formatTasksResult(tasks);
  }

  async getTasksPaginated(
    identifier: string,
    query?: TaskQueryDto,
  ): Promise<PaginatedResult<Record<string, any>>> {
    const project = await this.findProjectEntity(identifier);
    if (!project) {
      throw new NotFoundException('Dự án không tồn tại!');
    }

    const { page, limit, skip } = normalizePagination(query, 50);
    const qb = this.buildTasksQueryBuilder(project.id, query)
      .addOrderBy('task.id', 'ASC')
      .skip(skip)
      .take(limit);

    const [tasks, total] = await qb.getManyAndCount();
    const data = await this.formatTasksResult(tasks);

    return {
      data,
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async createTask(userId: string, identifier: string, dto: CreateTaskDto) {
    const project = await this.findProjectEntity(identifier);
    if (!project) {
      throw new NotFoundException('Dự án không tồn tại!');
    }

    const trimmedTitle = dto.title?.trim();
    if (!trimmedTitle) {
      throw new BadRequestException('Tiêu đề công việc không được để trống!');
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : null;
    const dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    this.assertValidDateRange(startDate, dueDate);

    // 1. Kiểm tra nếu có parentTaskId (Subtask)
    if (dto.parentTaskId) {
      const parentTask = await this.taskRepository.findOne({
        where: { id: dto.parentTaskId },
        relations: { type: true },
      });
      if (!parentTask) {
        throw new NotFoundException('Công việc cha không tồn tại!');
      }
      if (parentTask.project_id !== project.id) {
        throw new BadRequestException('Công việc cha không thuộc dự án này!');
      }
      if (parentTask.type?.isModule) {
        throw new BadRequestException(
          'Không thể chọn Module làm công việc cha (parentTaskId). Vui lòng dùng moduleId để gắn công việc vào Module!',
        );
      }
      if (parentTask.parent_task_id) {
        throw new BadRequestException(
          'Không thể tạo subtask cho một subtask khác (chỉ hỗ trợ tối đa 1 cấp subtask)!',
        );
      }
    }

    // 2. Kiểm tra CustomFields (bắt buộc isRequired + đúng kiểu dữ liệu + thuộc dự án)
    await this.validateCustomFields(project.id, dto.customFields, {
      enforceAllRequired: true,
    });

    // 3. Xác thực Status đích
    let statusId = dto.statusId;
    let resolvedStatus: Status;
    if (!statusId) {
      const defaultStatus =
        (await this.statusRepository.findOne({
          where: { project_id: project.id, is_default: true },
        })) ||
        (await this.statusRepository.findOne({
          where: { project_id: project.id },
          order: { position: 'ASC' },
        }));
      if (!defaultStatus) {
        throw new BadRequestException('Dự án chưa có trạng thái công việc!');
      }
      statusId = defaultStatus.id;
      resolvedStatus = defaultStatus;
    } else {
      const targetStatus = await this.statusRepository.findOne({
        where: { id: statusId, project_id: project.id },
      });
      if (!targetStatus) {
        throw new NotFoundException('Trạng thái không tồn tại trong dự án này!');
      }
      resolvedStatus = targetStatus;
    }

    // 4. Xác thực WorkType
    let typeId = dto.typeId;
    let resolvedType: WorkType | null = null;
    if (!typeId) {
      resolvedType =
        (await this.workTypeRepository.findOne({
          where: { project_id: project.id, is_default: true, isModule: false },
        })) ||
        (await this.workTypeRepository.findOne({
          where: { project_id: project.id, isModule: false },
          order: { created_at: 'ASC' },
        })) ||
        (await this.workTypeRepository.findOne({
          where: { project_id: project.id, is_default: true },
        })) ||
        (await this.workTypeRepository.findOne({
          where: { project_id: project.id },
          order: { created_at: 'ASC' },
        }));
      if (resolvedType) {
        typeId = resolvedType.id;
      }
    } else {
      resolvedType = await this.workTypeRepository.findOne({
        where: { id: typeId, project_id: project.id },
      });
      if (!resolvedType) {
        throw new BadRequestException('Loại công việc không tồn tại trong dự án này!');
      }
    }

    if (resolvedType?.isModule && dto.parentTaskId) {
      throw new BadRequestException('Module không thể là công việc con (Subtask)!');
    }

    if (dto.sprintId) {
      await this.assertSprintInProject(project, dto.sprintId);
    }

    if (dto.assigneeId) {
      await this.assertAssigneeInProject(project, dto.assigneeId);
    }

    if (dto.moduleId) {
      if (resolvedType?.isModule) {
        throw new BadRequestException('Một Module không thể thuộc về một Module khác!');
      }
      const moduleTarget = await this.taskRepository.findOne({
        where: { id: dto.moduleId },
        relations: { type: true },
      });
      if (!moduleTarget || moduleTarget.project_id !== project.id || !moduleTarget.type?.isModule) {
        throw new BadRequestException('Module được chọn không hợp lệ trong dự án này!');
      }
    }

    // 5. Kiểm tra WIP Limit (loại trừ Module và Subtask)
    await this.checkWipLimit(project, resolvedStatus, dto.sprintId ?? null, {
      isModule: Boolean(resolvedType?.isModule),
      isSubtask: Boolean(dto.parentTaskId),
    });

    // 6. Ghi nguyên tử Task + task_sequence + CustomFieldValues + Labels trong 1 Transaction
    const saved = await this.runInTransaction(async (manager) => {
      const nextSeq = await this.allocateTaskSequence(manager, project.id);
      const taskKey = `${project.key}-${nextSeq}`;
      const completedAt = resolvedStatus.category === StatusCategory.DONE ? new Date() : null;

      const taskPayload = {
        project_id: project.id,
        sprint_id: dto.sprintId || null,
        task_key: taskKey,
        title: trimmedTitle,
        description: dto.description?.trim() || null,
        type_id: typeId || null,
        status_id: statusId,
        story_points: dto.storyPoints ?? null,
        priority: dto.priority ?? TaskPriority.MEDIUM,
        assignee_id: dto.assigneeId || null,
        reporter_id: userId,
        position: dto.position ?? nextSeq * 1000,
        parent_task_id: dto.parentTaskId || null,
        module_id: dto.moduleId || null,
        estimated_hours: dto.estimatedHours ?? null,
        start_date: startDate,
        due_date: dueDate,
        completed_at: completedAt,
      };

      const savedTask = manager
        ? await manager.save(Task, manager.create(Task, taskPayload))
        : await this.taskRepository.save(this.taskRepository.create(taskPayload));

      if (dto.customFields && dto.customFields.length > 0) {
        if (manager) {
          const cfEntities = dto.customFields.map((cf) =>
            manager.create(CustomFieldValue, {
              taskId: savedTask.id,
              customFieldId: cf.customFieldId,
              value: cf.value,
            }),
          );
          await manager.save(CustomFieldValue, cfEntities);
        } else {
          const cfEntities = dto.customFields.map((cf) =>
            this.customFieldValueRepository.create({
              taskId: savedTask.id,
              customFieldId: cf.customFieldId,
              value: cf.value,
            }),
          );
          await this.customFieldValueRepository.save(cfEntities);
        }
      }

      if (dto.labelIds !== undefined) {
        await this.syncTaskLabels(savedTask.id, project.id, dto.labelIds, manager);
      }

      return savedTask;
    });

    if (this.notificationsService && saved.assignee_id && saved.assignee_id !== userId) {
      if (this.notificationsService.notifyTaskAssigned) {
        this.notificationsService.notifyTaskAssigned(saved.id, userId).catch(() => undefined);
      } else {
        this.notificationsService
          .createNotification({
            userId: saved.assignee_id,
            type: NotificationType.ASSIGNED,
            title: `Được giao việc: ${saved.task_key}`,
            message: `Bạn vừa được giao công việc "${saved.title}".`,
            data: {
              projectId: project.id,
              projectKey: project.key,
              taskId: saved.id,
              taskKey: saved.task_key,
            },
          })
          .catch(() => undefined);
      }
    }

    const created = await this.getTaskById(saved.id);
    this.realtimeGateway?.emitToProject(project.id, 'task:created', {
      task: created,
      actorId: userId,
    });
    return created;
  }

  async getTaskById(taskId: string, projectIdentifier?: string) {
    const t = await this.taskRepository.findOne({
      where: { id: taskId },
      relations: {
        status: true,
        type: true,
        assignee: true,
        reporter: true,
        sprint: true,
        parentTask: true,
        subtasks: {
          status: true,
          type: true,
          assignee: true,
        },
        moduleTask: true,
        moduleTasks: {
          status: true,
          type: true,
          assignee: true,
        },
      },
    });
    if (!t) {
      throw new NotFoundException('Công việc không tồn tại!');
    }
    await this.assertTaskInProject(t, projectIdentifier);

    const customFieldValues = await this.customFieldValueRepository.find({
      where: { taskId: t.id },
      relations: { customField: true },
    });

    const taskLabelRows = this.taskLabelRepository
      ? await this.taskLabelRepository.find({
          where: { taskId: t.id },
          relations: { label: true },
        })
      : [];

    const labels = taskLabelRows
      .filter((row) => Boolean(row.label))
      .map((row) => ({
        id: row.label.id,
        name: row.label.name,
        color: row.label.color,
      }));

    return {
      id: t.id,
      projectId: t.project_id,
      sprintId: t.sprint_id,
      sprint: t.sprint ? { id: t.sprint.id, name: t.sprint.name, status: t.sprint.status } : null,
      taskKey: t.task_key,
      title: t.title,
      description: t.description,
      typeId: t.type_id,
      type: t.type
        ? {
            id: t.type.id,
            name: t.type.name,
            icon: t.type.icon,
            color: t.type.color,
            isModule: Boolean(t.type.isModule),
          }
        : null,
      statusId: t.status_id,
      status: t.status ? { id: t.status.id, name: t.status.name, category: t.status.category, color: t.status.color } : null,
      storyPoints: t.story_points,
      priority: t.priority,
      assigneeId: t.assignee_id,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.full_name, avatarUrl: t.assignee.avatar_url } : null,
      reporterId: t.reporter_id,
      reporter: t.reporter ? { id: t.reporter.id, name: t.reporter.full_name, avatarUrl: t.reporter.avatar_url } : null,
      position: t.position,
      parentTaskId: t.parent_task_id,
      parentTask: t.parentTask ? { id: t.parentTask.id, taskKey: t.parentTask.task_key, title: t.parentTask.title } : null,
      moduleId: t.module_id,
      module: t.moduleTask
        ? { id: t.moduleTask.id, taskKey: t.moduleTask.task_key, title: t.moduleTask.title }
        : null,
      moduleTasks: (t.moduleTasks || []).map((mt) => ({
        id: mt.id,
        projectId: mt.project_id,
        taskKey: mt.task_key,
        title: mt.title,
        statusId: mt.status_id,
        status: mt.status
          ? { id: mt.status.id, name: mt.status.name, category: mt.status.category, color: mt.status.color }
          : null,
        typeId: mt.type_id,
        type: mt.type
          ? {
              id: mt.type.id,
              name: mt.type.name,
              icon: mt.type.icon,
              color: mt.type.color,
              isModule: Boolean(mt.type.isModule),
            }
          : null,
        assigneeId: mt.assignee_id,
        assignee: mt.assignee
          ? { id: mt.assignee.id, name: mt.assignee.full_name, avatarUrl: mt.assignee.avatar_url }
          : null,
        priority: mt.priority,
        storyPoints: mt.story_points,
        position: mt.position,
        dueDate: mt.due_date,
        createdAt: mt.created_at,
        updatedAt: mt.updated_at,
      })),
      subtasks: (t.subtasks || []).map((sub) => ({
        id: sub.id,
        projectId: sub.project_id,
        taskKey: sub.task_key,
        title: sub.title,
        statusId: sub.status_id,
        status: sub.status ? { id: sub.status.id, name: sub.status.name, category: sub.status.category, color: sub.status.color } : null,
        typeId: sub.type_id,
        type: sub.type ? { id: sub.type.id, name: sub.type.name, icon: sub.type.icon, color: sub.type.color } : null,
        assigneeId: sub.assignee_id,
        assignee: sub.assignee ? { id: sub.assignee.id, name: sub.assignee.full_name, avatarUrl: sub.assignee.avatar_url } : null,
        priority: sub.priority,
        storyPoints: sub.story_points,
        position: sub.position,
        dueDate: sub.due_date,
        createdAt: sub.created_at,
        updatedAt: sub.updated_at,
      })),
      estimatedHours: t.estimated_hours ? Number(t.estimated_hours) : null,
      startDate: t.start_date,
      dueDate: t.due_date,
      completedAt: t.completed_at ?? null,
      customFields: customFieldValues.map((cfv) => ({
        id: cfv.id,
        customFieldId: cfv.customFieldId,
        name: cfv.customField?.name,
        fieldType: cfv.customField?.fieldType,
        options: cfv.customField?.options,
        isRequired: cfv.customField?.isRequired,
        value: cfv.value,
      })),
      labels,
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    };
  }

  async updateTask(
    userId: string,
    taskId: string,
    dto: UpdateTaskDto,
    projectIdentifier?: string,
  ) {
    const task = await this.taskRepository.findOne({
      where: { id: taskId },
      relations: { status: true, type: true },
    });
    if (!task) {
      throw new NotFoundException('Công việc không tồn tại!');
    }
    await this.assertTaskInProject(task, projectIdentifier);

    if (dto.title !== undefined && !dto.title.trim()) {
      throw new BadRequestException('Tiêu đề công việc không được để trống!');
    }

    const nextStartDate =
      dto.startDate !== undefined ? (dto.startDate ? new Date(dto.startDate) : null) : task.start_date;
    const nextDueDate =
      dto.dueDate !== undefined ? (dto.dueDate ? new Date(dto.dueDate) : null) : task.due_date;
    this.assertValidDateRange(nextStartDate, nextDueDate);

    const previousAssigneeId = task.assignee_id;
    const previousStatusCategory = task.status?.category;
    const previousSprintId = task.sprint_id;
    const previousParentTaskId = task.parent_task_id;
    const previousWorkflowId = task.type?.workflowId || null;

    let cachedProject: Project | null | undefined;
    const getProject = async (): Promise<Project | null> => {
      if (cachedProject === undefined) {
        cachedProject = await this.projectRepository.findOne({
          where: { id: task.project_id },
        });
      }
      return cachedProject;
    };

    // 1. Kiểm tra thay đổi loại công việc (WorkType) và tính tương thích Workflow
    let effectiveType: WorkType | null | undefined = task.type;
    let workflowChanged = false;
    let targetWorkflowStatusIds: Set<string> | null = null;
    if (dto.typeId !== undefined && dto.typeId !== task.type_id) {
      const targetType = await this.workTypeRepository.findOne({
        where: { id: dto.typeId, project_id: task.project_id },
      });
      if (!targetType) {
        throw new BadRequestException('Loại công việc không tồn tại trong dự án này!');
      }
      if (Boolean(task.type?.isModule) !== Boolean(targetType.isModule)) {
        throw new BadRequestException('Không thể chuyển đổi qua lại giữa Module và loại công việc thường!');
      }

      const nextWorkflowId = targetType.workflowId || null;
      workflowChanged = nextWorkflowId !== previousWorkflowId;
      if (workflowChanged && nextWorkflowId) {
        targetWorkflowStatusIds = await this.getWorkflowConfiguredStatusIds(nextWorkflowId);
        const effectiveStatusId = dto.statusId ?? task.status_id;
        if (targetWorkflowStatusIds && !targetWorkflowStatusIds.has(effectiveStatusId)) {
          throw new BadRequestException(
            'Trạng thái hiện tại không thuộc quy trình (Workflow) của loại công việc mới. Vui lòng chọn trạng thái hợp lệ!',
          );
        }
      }

      effectiveType = targetType;
      task.type_id = dto.typeId;
      delete (task as Partial<Task>).type;
    }

    // 2. Kiểm tra WorkflowTransition nếu thay đổi statusId
    let nextStatus: Status | null = null;
    if (dto.statusId !== undefined && dto.statusId !== task.status_id) {
      const toStatus = await this.statusRepository.findOne({
        where: { id: dto.statusId, project_id: task.project_id },
      });
      if (!toStatus) {
        throw new NotFoundException('Trạng thái đích không tồn tại trong dự án!');
      }

      // Kiểm tra Workflow Transition khi cùng workflow, hoặc trạng thái cũ cũng nằm trong workflow mới
      const shouldCheckTransition =
        !workflowChanged ||
        !targetWorkflowStatusIds ||
        targetWorkflowStatusIds.has(task.status_id);

      if (shouldCheckTransition) {
        await this.validateWorkflowTransition(
          task.project_id,
          task.status || ({ id: task.status_id } as Status),
          toStatus,
          effectiveType,
        );
      }

      nextStatus = toStatus;
    }

    // 3. Kiểm tra parentTaskId nếu cập nhật (bảo toàn phân cấp Module -> Task -> Subtask)
    let nextParentTaskId = task.parent_task_id;
    if (dto.parentTaskId !== undefined) {
      if (dto.parentTaskId === task.id) {
        throw new BadRequestException('Công việc không thể tự làm công việc cha của chính nó!');
      }
      if (dto.parentTaskId) {
        if (effectiveType?.isModule) {
          throw new BadRequestException('Module không thể trở thành công việc con (Subtask)!');
        }
        const existingSubtaskCount = await this.taskRepository.count({
          where: { parent_task_id: task.id },
        });
        if (existingSubtaskCount > 0) {
          throw new BadRequestException(
            'Không thể chuyển công việc đang có subtask con thành subtask của công việc khác (tối đa 1 cấp subtask)!',
          );
        }
        const parentTask = await this.taskRepository.findOne({
          where: { id: dto.parentTaskId },
          relations: { type: true },
        });
        if (!parentTask) {
          throw new NotFoundException('Công việc cha không tồn tại!');
        }
        if (parentTask.project_id !== task.project_id) {
          throw new BadRequestException('Công việc cha không thuộc dự án này!');
        }
        if (parentTask.type?.isModule) {
          throw new BadRequestException(
            'Không thể chọn Module làm công việc cha (parentTaskId). Vui lòng dùng moduleId để gắn công việc vào Module!',
          );
        }
        if (parentTask.parent_task_id) {
          throw new BadRequestException('Không thể chọn một subtask làm cha!');
        }
      }
      nextParentTaskId = dto.parentTaskId;
    }

    // 4. Kiểm tra moduleId nếu cập nhật
    if (dto.moduleId !== undefined) {
      if (dto.moduleId === task.id) {
        throw new BadRequestException('Công việc không thể tự thuộc về chính nó!');
      }
      if (dto.moduleId) {
        if (effectiveType?.isModule) {
          throw new BadRequestException('Một Module không thể thuộc về một Module khác!');
        }
        const moduleTarget = await this.taskRepository.findOne({
          where: { id: dto.moduleId },
          relations: { type: true },
        });
        if (!moduleTarget || moduleTarget.project_id !== task.project_id || !moduleTarget.type?.isModule) {
          throw new BadRequestException('Module được chọn không hợp lệ trong dự án này!');
        }
      }
      task.module_id = dto.moduleId;
    }

    // 5. Kiểm tra sprintId nếu cập nhật (chặn Kanban & Sprint COMPLETED)
    const nextSprintId = dto.sprintId !== undefined ? dto.sprintId : task.sprint_id;
    if (dto.sprintId !== undefined && dto.sprintId) {
      const project = await getProject();
      await this.assertSprintInProject(project || task.project_id, dto.sprintId);
    }

    // 6. Kiểm tra WIP Limit khi đổi status, đổi sprint (Scrumban), hoặc nâng Subtask lên Task thường
    const statusChanged = Boolean(nextStatus);
    const sprintChanged = dto.sprintId !== undefined && dto.sprintId !== previousSprintId;
    const promotedFromSubtask = Boolean(previousParentTaskId && nextParentTaskId === null);

    if (statusChanged || sprintChanged || promotedFromSubtask) {
      const project = await getProject();
      const shouldCheckWip =
        statusChanged ||
        promotedFromSubtask ||
        (sprintChanged && project?.methodology === ProjectMethodology.SCRUMBAN);

      if (shouldCheckWip) {
        const effectiveStatus =
          nextStatus ||
          task.status ||
          (await this.statusRepository.findOne({
            where: { id: task.status_id, project_id: task.project_id },
          }));

        if (effectiveStatus) {
          await this.checkWipLimit(project, effectiveStatus, nextSprintId, {
            isModule: Boolean(effectiveType?.isModule),
            isSubtask: Boolean(nextParentTaskId),
            excludeTaskId: task.id,
          });
        }
      }
    }

    // 7. Kiểm tra assignee & CustomFields trước khi mở Transaction
    if (dto.assigneeId !== undefined && dto.assigneeId) {
      const project = await getProject();
      await this.assertAssigneeInProject(project || task.project_id, dto.assigneeId);
    }

    if (dto.customFields && dto.customFields.length > 0) {
      await this.validateCustomFields(task.project_id, dto.customFields, {
        enforceAllRequired: false,
      });
    }

    // 8. Áp dụng thay đổi lên entity Task (gồm completed_at)
    if (nextStatus) {
      task.status_id = nextStatus.id;
      task.status = nextStatus;
      if (nextStatus.category === StatusCategory.DONE && previousStatusCategory !== StatusCategory.DONE) {
        task.completed_at = new Date();
      } else if (
        nextStatus.category !== StatusCategory.DONE &&
        previousStatusCategory === StatusCategory.DONE
      ) {
        task.completed_at = null;
      }
    }
    if (dto.parentTaskId !== undefined) task.parent_task_id = nextParentTaskId;
    if (dto.title !== undefined) task.title = dto.title.trim();
    if (dto.description !== undefined) task.description = dto.description ? dto.description.trim() : null;
    if (dto.sprintId !== undefined) task.sprint_id = dto.sprintId;
    if (dto.storyPoints !== undefined) task.story_points = dto.storyPoints;
    if (dto.priority !== undefined) task.priority = dto.priority;
    if (dto.assigneeId !== undefined) task.assignee_id = dto.assigneeId;
    if (dto.position !== undefined) task.position = dto.position;
    if (dto.estimatedHours !== undefined) task.estimated_hours = dto.estimatedHours;
    if (dto.startDate !== undefined) task.start_date = nextStartDate;
    if (dto.dueDate !== undefined) task.due_date = nextDueDate;

    // 9. Lưu nguyên tử Task + CustomFieldValues + Labels trong 1 Transaction
    await this.runInTransaction(async (manager) => {
      if (manager) {
        await manager.save(Task, task);
      } else {
        await this.taskRepository.save(task);
      }

      if (dto.customFields && dto.customFields.length > 0) {
        for (const cf of dto.customFields) {
          const existing = manager
            ? await manager.findOne(CustomFieldValue, {
                where: { taskId: task.id, customFieldId: cf.customFieldId },
              })
            : await this.customFieldValueRepository.findOne({
                where: { taskId: task.id, customFieldId: cf.customFieldId },
              });
          if (existing) {
            existing.value = cf.value;
            if (manager) {
              await manager.save(CustomFieldValue, existing);
            } else {
              await this.customFieldValueRepository.save(existing);
            }
          } else if (manager) {
            const newCf = manager.create(CustomFieldValue, {
              taskId: task.id,
              customFieldId: cf.customFieldId,
              value: cf.value,
            });
            await manager.save(CustomFieldValue, newCf);
          } else {
            const newCf = this.customFieldValueRepository.create({
              taskId: task.id,
              customFieldId: cf.customFieldId,
              value: cf.value,
            });
            await this.customFieldValueRepository.save(newCf);
          }
        }
      }

      if (dto.labelIds !== undefined) {
        await this.syncTaskLabels(task.id, task.project_id, dto.labelIds, manager);
      }
    });

    if (
      this.notificationsService?.notifyTaskAssigned &&
      dto.assigneeId !== undefined &&
      task.assignee_id &&
      task.assignee_id !== previousAssigneeId &&
      task.assignee_id !== userId
    ) {
      this.notificationsService.notifyTaskAssigned(task.id, userId).catch(() => undefined);
    }

    if (
      this.notificationsService &&
      task.status?.category === StatusCategory.DONE &&
      previousStatusCategory !== StatusCategory.DONE &&
      task.reporter_id &&
      task.reporter_id !== userId
    ) {
      const nav = await this.resolveProjectNavContext(task.project_id, cachedProject);
      this.notificationsService
        .createNotification({
          userId: task.reporter_id,
          type: NotificationType.STATUS_CHANGED,
          title: `Hoàn thành: ${task.task_key}`,
          message: `Công việc "${task.title}" đã được chuyển sang trạng thái Hoàn thành.`,
          data: {
            ...(nav.workspaceSlug ? { workspaceSlug: nav.workspaceSlug } : {}),
            projectId: task.project_id,
            ...(nav.projectKey ? { projectKey: nav.projectKey } : {}),
            taskId: task.id,
            taskKey: task.task_key,
          },
        })
        .catch(() => undefined);
    }

    const updated = await this.getTaskById(task.id);
    this.realtimeGateway?.emitToProject(task.project_id, 'task:updated', {
      task: updated,
      actorId: userId,
    });
    return updated;
  }

  /**
   * Lưu thay đổi vị trí Task và tự động cân bằng lại (rebalance) cột `position` trong Transaction
   * khi khoảng cách giữa hai task liên tiếp nhỏ hơn 2 (chống cạn số nguyên int4 sau nhiều lần kéo thả).
   */
  private async persistTaskMoveWithRebalance(
    task: Task,
    requestedPosition: number | undefined,
  ): Promise<boolean> {
    const manager = this.taskRepository.manager;
    const canTransact = Boolean(manager && 'transaction' in manager);
    if (!canTransact || requestedPosition === undefined) {
      await this.taskRepository.save(task);
      return false;
    }

    let rebalanced = false;
    await manager.transaction(async (tx) => {
      await tx.save(Task, task);

      // Khóa toàn bộ task trong cùng phạm vi (project_id, sprint_id) để đảm bảo thứ tự & chống race condition
      const qb = tx
        .createQueryBuilder(Task, 't')
        .setLock('pessimistic_write')
        .select(['t.id', 't.position', 't.created_at'])
        .where('t.project_id = :projectId', { projectId: task.project_id })
        .orderBy('t.position', 'ASC')
        .addOrderBy('t.created_at', 'ASC')
        .addOrderBy('t.id', 'ASC');

      if (task.sprint_id) {
        qb.andWhere('t.sprint_id = :sprintId', { sprintId: task.sprint_id });
      } else {
        qb.andWhere('t.sprint_id IS NULL');
      }

      const siblings = await qb.getMany();
      if (siblings.length <= 1) {
        return;
      }

      // Đặt task vừa di chuyển đứng trước phần tử trùng position (phù hợp với phép làm tròn midpoint lên)
      siblings.sort((a, b) => {
        const posDiff = (a.position ?? 0) - (b.position ?? 0);
        if (posDiff !== 0) return posDiff;
        if (a.id === task.id && b.id !== task.id) return -1;
        if (b.id === task.id && a.id !== task.id) return 1;
        const timeDiff = (a.created_at?.getTime() ?? 0) - (b.created_at?.getTime() ?? 0);
        if (timeDiff !== 0) return timeDiff;
        return a.id.localeCompare(b.id);
      });

      let needsRebalance = Math.abs(requestedPosition) > 1_000_000_000;
      if (!needsRebalance) {
        for (let i = 1; i < siblings.length; i += 1) {
          const gap = (siblings[i].position ?? 0) - (siblings[i - 1].position ?? 0);
          if (gap < 2) {
            needsRebalance = true;
            break;
          }
        }
      }

      if (!needsRebalance) {
        return;
      }

      const REBALANCE_STEP = 1000;
      const cases: string[] = [];
      const params: Array<string | number> = [];
      const idPlaceholders: string[] = [];

      siblings.forEach((sib, index) => {
        const nextPos = (index + 1) * REBALANCE_STEP;
        const idIdx = params.push(sib.id);
        const posIdx = params.push(nextPos);
        cases.push(`WHEN $${idIdx}::uuid THEN $${posIdx}::int`);
        idPlaceholders.push(`$${idIdx}::uuid`);
        if (sib.id === task.id) {
          task.position = nextPos;
        }
      });

      await tx.query(
        `UPDATE tasks SET position = CASE id ${cases.join(' ')} END WHERE id IN (${idPlaceholders.join(', ')})`,
        params,
      );
      rebalanced = true;
    });

    return rebalanced;
  }

  async moveTask(
    userId: string,
    projectIdOrTaskId: string,
    taskIdOrDto: string | MoveTaskDto,
    maybeDto?: MoveTaskDto,
  ) {
    let taskId: string;
    let dto: MoveTaskDto;

    if (typeof taskIdOrDto === 'string') {
      taskId = taskIdOrDto;
      dto = maybeDto!;
    } else {
      taskId = projectIdOrTaskId;
      dto = taskIdOrDto;
    }

    const task = await this.taskRepository.findOne({
      where: { id: taskId },
      relations: { status: true, type: true },
    });
    if (!task) {
      throw new NotFoundException('Công việc không tồn tại!');
    }
    await this.assertTaskInProject(
      task,
      typeof taskIdOrDto === 'string' ? projectIdOrTaskId : undefined,
    );

    const previousStatusCategory = task.status?.category;
    const effectiveProjectId = task.project_id;
    let cachedProject: Project | null | undefined;
    const getProject = async (): Promise<Project | null> => {
      if (cachedProject === undefined) {
        cachedProject = await this.projectRepository.findOne({
          where: { id: effectiveProjectId },
        });
      }
      return cachedProject;
    };

    if (dto.sprintId) {
      const project = await getProject();
      await this.assertSprintInProject(project || effectiveProjectId, dto.sprintId);
    }
    const targetStatusId = dto.toStatusId || dto.statusId;

    // Trường hợp 1: Sắp xếp lại trong cùng 1 cột (hoặc đổi sprint mà giữ nguyên cột)
    if (!targetStatusId || targetStatusId === task.status_id) {
      const sprintChanged = dto.sprintId !== undefined && dto.sprintId !== task.sprint_id;
      if (sprintChanged) {
        const project = await getProject();
        if (project?.methodology === ProjectMethodology.SCRUMBAN) {
          const currentStatus =
            task.status ||
            (await this.statusRepository.findOne({
              where: { id: task.status_id, project_id: effectiveProjectId },
            }));
          if (currentStatus) {
            await this.checkWipLimit(project, currentStatus, dto.sprintId ?? null, {
              isModule: Boolean(task.type?.isModule),
              isSubtask: Boolean(task.parent_task_id),
              excludeTaskId: task.id,
            });
          }
        }
      }

      if (dto.sprintId !== undefined) task.sprint_id = dto.sprintId;
      if (dto.position !== undefined) task.position = dto.position;
      const rebalanced = await this.persistTaskMoveWithRebalance(task, dto.position);
      const updated = await this.getTaskById(task.id);
      this.realtimeGateway?.emitToProject(effectiveProjectId, 'task:moved', {
        task: updated,
        actorId: userId,
        rebalanced,
      });
      return updated;
    }

    // Trường hợp 2: Kéo chuyển sang cột khác
    const toStatus = await this.statusRepository.findOne({
      where: { id: targetStatusId, project_id: effectiveProjectId },
    });
    if (!toStatus) {
      throw new NotFoundException('Trạng thái đích không tồn tại trong dự án!');
    }

    // Bước 1: Kiểm tra Workflow Transition (ưu tiên workflow của workType, fallback về workflow duy nhất của dự án)
    await this.validateWorkflowTransition(
      effectiveProjectId,
      task.status || ({ id: task.status_id } as Status),
      toStatus,
      task.type,
    );

    // Bước 2: Kiểm tra WIP Limit theo phương pháp quản lý (loại trừ Module và Subtask)
    const project = await getProject();
    const targetSprintId = dto.sprintId !== undefined ? dto.sprintId : task.sprint_id;
    await this.checkWipLimit(project, toStatus, targetSprintId, {
      isModule: Boolean(task.type?.isModule),
      isSubtask: Boolean(task.parent_task_id),
      excludeTaskId: task.id,
    });

    // Bước 3: Cập nhật (đồng bộ status, completed_at, position, sprint_id)
    task.status_id = targetStatusId;
    task.status = toStatus;
    if (toStatus.category === StatusCategory.DONE && previousStatusCategory !== StatusCategory.DONE) {
      task.completed_at = new Date();
    } else if (
      toStatus.category !== StatusCategory.DONE &&
      previousStatusCategory === StatusCategory.DONE
    ) {
      task.completed_at = null;
    }
    if (dto.position !== undefined) task.position = dto.position;
    if (dto.sprintId !== undefined) task.sprint_id = dto.sprintId;

    const rebalanced = await this.persistTaskMoveWithRebalance(task, dto.position);

    if (
      this.notificationsService &&
      task.status?.category === StatusCategory.DONE &&
      previousStatusCategory !== StatusCategory.DONE &&
      task.reporter_id &&
      task.reporter_id !== userId
    ) {
      const nav = await this.resolveProjectNavContext(task.project_id, cachedProject);
      this.notificationsService
        .createNotification({
          userId: task.reporter_id,
          type: NotificationType.STATUS_CHANGED,
          title: `Hoàn thành: ${task.task_key}`,
          message: `Công việc "${task.title}" đã được chuyển sang trạng thái Hoàn thành.`,
          data: {
            ...(nav.workspaceSlug ? { workspaceSlug: nav.workspaceSlug } : {}),
            projectId: task.project_id,
            ...(nav.projectKey ? { projectKey: nav.projectKey } : {}),
            taskId: task.id,
            taskKey: task.task_key,
          },
        })
        .catch(() => undefined);
    }
    const updated = await this.getTaskById(task.id);
    this.realtimeGateway?.emitToProject(task.project_id, 'task:updated', {
      task: updated,
      actorId: userId,
      rebalanced,
    });
    return updated;
  }

  private async canModerateTasks(projectId: string, userId: string): Promise<boolean> {
    const project = await this.projectRepository.findOne({ where: { id: projectId } });
    if (!project) return false;
    if (project.owner_id === userId) return true;

    if (this.workspaceMemberRepository) {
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
    }

    if (this.projectMemberRepository) {
      const projMember = await this.projectMemberRepository.findOne({
        where: { project_id: project.id, user_id: userId },
        relations: {
          roleEntity: {
            rolePermissions: {
              permission: true,
            },
          },
        },
      });

      if (projMember) {
        const isProjOwner =
          projMember.role === ProjectRole.OWNER ||
          projMember.roleEntity?.name?.toUpperCase() === 'OWNER';
        const hasProjectManagePerm = projMember.roleEntity?.rolePermissions?.some(
          (rp) => rp.permission?.code === 'PROJECT_MANAGE',
        );
        if (isProjOwner || hasProjectManagePerm) {
          return true;
        }
      }
    }

    return false;
  }

  async deleteTask(userId: string, taskId: string, projectIdentifier?: string) {
    const task = await this.taskRepository.findOne({
      where: { id: taskId },
      relations: { subtasks: true, type: true },
    });
    if (!task) {
      throw new NotFoundException('Công việc không tồn tại!');
    }
    await this.assertTaskInProject(task, projectIdentifier);

    // Chỉ người tạo công việc hoặc Chủ dự án / Quản trị viên mới được xóa công việc
    if (
      task.reporter_id !== userId &&
      (this.projectMemberRepository || this.workspaceMemberRepository)
    ) {
      const canModerate = await this.canModerateTasks(task.project_id, userId);
      if (!canModerate) {
        throw new ForbiddenException(
          'Chỉ người tạo công việc hoặc Chủ dự án mới có quyền xóa công việc này!',
        );
      }
    }

    // Xóa mềm subtasks con + gỡ module_id nếu xóa Module trong cùng 1 Transaction
    await this.runInTransaction(async (manager) => {
      if (manager) {
        if (task.type?.isModule) {
          await manager.update(
            Task,
            { project_id: task.project_id, module_id: task.id },
            { module_id: null },
          );
        }
        if (task.subtasks && task.subtasks.length > 0) {
          if (typeof manager.softRemove === 'function') {
            await manager.softRemove(task.subtasks);
          } else {
            await manager.remove(task.subtasks);
          }
        }
        if (typeof manager.softRemove === 'function') {
          await manager.softRemove(task);
        } else {
          await manager.remove(task);
        }
      } else {
        if (task.type?.isModule && typeof this.taskRepository.update === 'function') {
          await this.taskRepository.update(
            { project_id: task.project_id, module_id: task.id },
            { module_id: null },
          );
        }
        if (task.subtasks && task.subtasks.length > 0) {
          if (typeof this.taskRepository.softRemove === 'function') {
            await this.taskRepository.softRemove(task.subtasks);
          } else if (typeof this.taskRepository.remove === 'function') {
            await this.taskRepository.remove(task.subtasks);
          }
        }
        if (typeof this.taskRepository.softRemove === 'function') {
          await this.taskRepository.softRemove(task);
        } else if (typeof this.taskRepository.remove === 'function') {
          await this.taskRepository.remove(task);
        }
      }
    });

    this.realtimeGateway?.emitToProject(task.project_id, 'task:deleted', {
      taskId: task.id,
      actorId: userId,
    });

    return { success: true };
  }
}
