import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Length } from 'class-validator';

export class VerifyOtpDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Địa chỉ email không hợp lệ!' })
  @IsNotEmpty({ message: 'Email không được để trống!' })
  email: string;

  @IsString({ message: 'OTP phải là chuỗi ký tự!' })
  @Length(6, 6, { message: 'OTP phải có đúng 6 chữ số!' })
  @IsNotEmpty({ message: 'OTP không được để trống!' })
  otp: string;
}
