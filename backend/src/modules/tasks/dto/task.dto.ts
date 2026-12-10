import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsInt,
  IsNumber,
  IsUUID,
  IsArray,
  IsDateString,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { TaskPriority } from '../entities/task.entity.js';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

export interface TaskCustomFieldValueInput {
  customFieldId: string;
  value: any;
}

export class CreateTaskDto {
  @IsString()
  @IsNotEmpty({ message: 'Tiêu đề công việc không được để trống' })
  @MaxLength(255, { message: 'Tiêu đề công việc tối đa 255 ký tự' })
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  sprintId?: string | null;

  @IsUUID()
  @IsOptional()
  typeId?: string;

  @IsUUID()
  @IsOptional()
  statusId?: string;

  @IsInt({ message: 'Story points phải là số nguyên' })
  @Min(0, { message: 'Story points không được âm' })
  @Max(999999, { message: 'Story points vượt quá giới hạn cho phép' })
  @IsOptional()
  storyPoints?: number;

  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @IsUUID()
  @IsOptional()
  assigneeId?: string;

  @IsInt()
  @IsOptional()
  position?: number;

  @IsUUID()
  @IsOptional()
  parentTaskId?: string;

  @IsUUID()
  @IsOptional()
  moduleId?: string | null;

  @IsNumber({}, { message: 'Thời gian ước lượng phải là số' })
  @Min(0, { message: 'Thời gian ước lượng không được âm' })
  @Max(999999.99, { message: 'Thời gian ước lượng tối đa 999999.99 giờ' })
  @IsOptional()
  estimatedHours?: number;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  dueDate?: string;

  @IsArray()
  @IsOptional()
  customFields?: TaskCustomFieldValueInput[];

  @IsArray()
  @IsUUID('all', { each: true })
  @IsOptional()
  labelIds?: string[];
}

export class UpdateTaskDto {
  @IsString()
  @IsNotEmpty({ message: 'Tiêu đề công việc không được để trống' })
  @MaxLength(255, { message: 'Tiêu đề công việc tối đa 255 ký tự' })
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID()
  @IsOptional()
  sprintId?: string | null;

  @IsUUID()
  @IsOptional()
  typeId?: string;

  @IsUUID()
  @IsOptional()
  statusId?: string;

  @IsInt({ message: 'Story points phải là số nguyên' })
  @Min(0, { message: 'Story points không được âm' })
  @Max(999999, { message: 'Story points vượt quá giới hạn cho phép' })
  @IsOptional()
  storyPoints?: number | null;

  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @IsUUID()
  @IsOptional()
  assigneeId?: string | null;

  @IsInt()
  @IsOptional()
  position?: number;

  @IsUUID()
  @IsOptional()
  parentTaskId?: string | null;

  @IsUUID()
  @IsOptional()
  moduleId?: string | null;

  @IsNumber({}, { message: 'Thời gian ước lượng phải là số' })
  @Min(0, { message: 'Thời gian ước lượng không được âm' })
  @Max(999999.99, { message: 'Thời gian ước lượng tối đa 999999.99 giờ' })
  @IsOptional()
  estimatedHours?: number | null;

  @IsDateString()
  @IsOptional()
  startDate?: string | null;

  @IsDateString()
  @IsOptional()
  dueDate?: string | null;

  @IsArray()
  @IsOptional()
  customFields?: TaskCustomFieldValueInput[];

  @IsArray()
  @IsUUID('all', { each: true })
  @IsOptional()
  labelIds?: string[];
}

export class MoveTaskDto {
  @IsUUID()
  @IsOptional()
  sprintId?: string | null;

  @IsUUID()
  @IsOptional()
  statusId?: string;

  @IsUUID()
  @IsOptional()
  toStatusId?: string;

  @IsInt()
  @IsOptional()
  position?: number;
}

export class TaskQueryDto extends PaginationQueryDto {
  @IsString()
  @IsOptional()
  search?: string;

  @IsString()
  @IsOptional()
  sprintId?: string;

  @IsOptional()
  isBacklog?: boolean | string;

  @IsOptional()
  excludeModules?: boolean | string;

  @IsUUID()
  @IsOptional()
  statusId?: string;

  @IsUUID()
  @IsOptional()
  workTypeId?: string;

  @IsString()
  @IsOptional()
  moduleId?: string;

  @IsUUID()
  @IsOptional()
  labelId?: string;

  @IsString()
  @IsOptional()
  assigneeId?: string;

  @IsEnum(TaskPriority)
  @IsOptional()
  priority?: TaskPriority;

  @IsString()
  @IsOptional()
  sortBy?: 'position' | 'dueDate' | 'priority' | 'createdAt';

  @IsString()
  @IsOptional()
  sortOrder?: 'ASC' | 'DESC';
}
