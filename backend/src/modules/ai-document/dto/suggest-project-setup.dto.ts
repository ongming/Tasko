import { IsOptional, IsString, MaxLength } from 'class-validator';

export class SuggestProjectSetupDto {
  @IsOptional()
  @IsString({ message: 'Tên dự án phải là chuỗi ký tự.' })
  @MaxLength(150, { message: 'Tên dự án không được vượt quá 150 ký tự.' })
  projectName?: string;

  @IsOptional()
  @IsString({ message: 'Mô tả dự án phải là chuỗi ký tự.' })
  @MaxLength(5000, { message: 'Mô tả dự án không được vượt quá 5000 ký tự.' })
  prompt?: string;
}
