import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsDateString,
  IsInt,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateSprintDto {
  @IsString()
  @MaxLength(100, { message: 'Tên Sprint tối đa 100 ký tự' })
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  goal?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @IsInt()
  @IsOptional()
  position?: number;
}

export class UpdateSprintDto {
  @IsString()
  @MaxLength(100, { message: 'Tên Sprint tối đa 100 ký tự' })
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  goal?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @IsInt()
  @IsOptional()
  position?: number;
}

export class StartSprintDto {
  @IsString()
  @MaxLength(100, { message: 'Tên Sprint tối đa 100 ký tự' })
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  goal?: string;

  @IsDateString()
  @IsNotEmpty({ message: 'Ngày bắt đầu Sprint không được để trống' })
  startDate: string;

  @IsDateString()
  @IsNotEmpty({ message: 'Ngày kết thúc Sprint không được để trống' })
  endDate: string;
}

export class CompleteSprintDto {
  @IsUUID()
  @IsOptional()
  targetSprintId?: string | null;
}
