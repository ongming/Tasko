import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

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
