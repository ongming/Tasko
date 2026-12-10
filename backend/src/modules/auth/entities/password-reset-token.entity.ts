import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity.js';

@Entity('password_reset_tokens')
@Index('idx_password_reset_tokens_user_used', ['user_id', 'is_used'])
@Index('idx_password_reset_tokens_expires_at', ['expires_at'])
export class PasswordResetToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Mã băm SHA-256 của OTP (KHÔNG đặt UNIQUE trên otp_hash để tránh va chạm giữa các user)
  @Column({ type: 'varchar', length: 255 })
  otp_hash: string;

  // Thời điểm OTP hết hạn (mặc định 15 phút kể từ khi tạo)
  @Column({ type: 'timestamp with time zone' })
  expires_at: Date;

  // Trạng thái đã sử dụng (mặc định false)
  @Column({ type: 'boolean', default: false })
  is_used: boolean;

  // Khóa ngoại nối về User cần đặt lại mật khẩu
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  user_id: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;
}
