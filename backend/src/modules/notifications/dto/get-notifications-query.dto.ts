import { IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto.js';

export class GetNotificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  unreadOnly?: string;
}
