import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class FindTaskCommentsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(['ASC', 'DESC'], { message: 'sortOrder chỉ chấp nhận ASC hoặc DESC' })
  sortOrder?: 'ASC' | 'DESC';
}

export class CreateTaskCommentDto {
  @Transform(trimString)
  @IsString({ message: 'Nội dung bình luận phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Nội dung bình luận không được để trống' })
  @MaxLength(5000, { message: 'Nội dung bình luận không được vượt quá 5000 ký tự' })
  content: string;

  @IsOptional()
  @IsArray({ message: 'Danh sách người được nhắc đến không hợp lệ' })
  @ArrayMaxSize(20, { message: 'Chỉ được nhắc tối đa 20 thành viên trong một bình luận' })
  @IsUUID('4', { each: true, message: 'ID người được nhắc đến không hợp lệ' })
  mentionedUserIds?: string[];
}

export class UpdateTaskCommentDto {
  @Transform(trimString)
  @IsString({ message: 'Nội dung bình luận phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Nội dung bình luận không được để trống' })
  @MaxLength(5000, { message: 'Nội dung bình luận không được vượt quá 5000 ký tự' })
  content: string;
}
