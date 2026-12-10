import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  UnauthorizedException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import { User } from '../auth/entities/user.entity.js';
import { Session } from '../auth/entities/session.entity.js';
import { ProjectAccessResolver } from '../rbac/project-access-resolver.service.js';
import type { ICloudinaryService } from '../cloudinary/interfaces/cloudinary-service.interface.js';
import { CLOUDINARY_SERVICE } from '../cloudinary/interfaces/cloudinary-service.interface.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';

export interface SanitizedUser {
  id: string;
  email: string;
  full_name: string;
  fullName: string;
  avatar_url: string | null;
  avatarUrl: string | null;
  is_active: boolean;
  emailVerified: boolean;
  hasPassword: boolean;
  created_at: Date;
  createdAt: Date;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,

    @Inject(CLOUDINARY_SERVICE)
    private readonly cloudinaryService: ICloudinaryService,

    @Optional()
    private readonly projectAccessResolver?: ProjectAccessResolver,
  ) {}

  /**
   * Helper chuyển đổi User Entity sang định dạng an toàn cho Frontend
   */
  private sanitizeUser(user: User): SanitizedUser {
    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      fullName: user.full_name,
      avatar_url: user.avatar_url,
      avatarUrl: user.avatar_url,
      is_active: user.is_active,
      emailVerified: user.is_active,
      hasPassword: Boolean(user.password_hash),
      created_at: user.created_at,
      createdAt: user.created_at,
    };
  }

  private async findUserWithPasswordFlag(userId: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        password_hash: true,
        full_name: true,
        avatar_url: true,
        is_active: true,
        created_at: true,
        updated_at: true,
      },
    });
  }

  /**
   * Lấy thông tin hồ sơ người dùng đang đăng nhập
   */
  async getProfile(userId: string): Promise<SanitizedUser> {
    const user = await this.findUserWithPasswordFlag(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin người dùng.');
    }
    return this.sanitizeUser(user);
  }

  /**
   * Cập nhật thông tin hồ sơ (Họ và tên)
   */
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<SanitizedUser> {
    const user = await this.findUserWithPasswordFlag(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin người dùng.');
    }

    if (dto.fullName !== undefined) {
      user.full_name = dto.fullName.trim();
    }

    const saved = await this.userRepository.save(user);
    return this.sanitizeUser(saved);
  }

  /**
   * Tải ảnh đại diện lên Cloudinary và cập nhật URL vào CSDL
   */
  async updateAvatar(
    userId: string,
    file: Express.Multer.File,
  ): Promise<SanitizedUser> {
    const user = await this.findUserWithPasswordFlag(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin người dùng.');
    }

    const avatarUrl = await this.cloudinaryService.uploadImage(
      file,
      'tasko/avatars',
    );
    user.avatar_url = avatarUrl;

    const saved = await this.userRepository.save(user);
    return this.sanitizeUser(saved);
  }

  /**
   * Đổi mật khẩu tài khoản
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.findUserWithPasswordFlag(userId);
    if (!user) {
      throw new NotFoundException('Không tìm thấy thông tin người dùng.');
    }

    // Nếu tài khoản chưa có password_hash (đăng ký qua Google chưa có mật khẩu)
    if (!user.password_hash) {
      throw new BadRequestException(
        'Tài khoản đăng nhập bằng Google chưa được thiết lập mật khẩu.',
      );
    }

    // So khớp mật khẩu hiện tại
    const isMatch = await bcrypt.compare(
      dto.currentPassword,
      user.password_hash,
    );
    if (!isMatch) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }

    // Kiểm tra mật khẩu mới không được trùng mật khẩu cũ
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'Mật khẩu mới không được trùng với mật khẩu hiện tại.',
      );
    }

    // Băm mật khẩu mới bằng bcrypt với 10 salt rounds (chuẩn auth.service)
    const saltRounds = 10;
    user.password_hash = await bcrypt.hash(dto.newPassword, saltRounds);

    const manager = this.userRepository.manager;
    if (manager && 'transaction' in manager && typeof manager.transaction === 'function') {
      await manager.transaction(async (txManager) => {
        await txManager.save(User, user);
        // Thu hồi toàn bộ phiên đăng nhập cũ sau khi đổi mật khẩu
        await txManager.delete(Session, { user_id: user.id });
      });
    } else {
      await this.userRepository.save(user);
      await this.sessionRepository.delete({ user_id: user.id });
    }

    return { message: 'Đổi mật khẩu thành công.' };
  }

  /**
   * 5. TÌM KIẾM NGƯỜI DÙNG BẰNG EMAIL HOẶC HỌ TÊN (CHỐNG WILDCARD ENUMERATION)
   */
  async searchUsers(
    query: string,
    currentUserId?: string,
    limit: number = 10,
    workspaceId?: string,
  ): Promise<Array<{ id: string; email: string; fullName: string; avatarUrl: string | null }>> {
    const q = query?.trim();
    // Chặn truy vấn quá ngắn hoặc chỉ gồm ký tự wildcard SQL (% / _ / \)
    const meaningfulChars = q ? q.replace(/[%_\\\s]+/g, '') : '';
    if (!q || meaningfulChars.length < 2) {
      return [];
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 10);
    const escaped = q.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escaped}%`;

    let resolvedWorkspaceId: string | null = null;
    if (workspaceId?.trim()) {
      if (this.projectAccessResolver && currentUserId) {
        const access = await this.projectAccessResolver.assertWorkspacePermission(
          currentUserId,
          workspaceId.trim(),
          ['WORKSPACE_PROJECT_VIEW'],
        );
        resolvedWorkspaceId = access.workspaceId;
      } else {
        resolvedWorkspaceId = workspaceId.trim();
      }
    }

    const qb = this.userRepository
      .createQueryBuilder('user')
      .where('user.is_active = :isActive', { isActive: true });

    if (resolvedWorkspaceId) {
      qb.innerJoin(
        'workspace_members',
        'wm',
        'wm.user_id = user.id AND wm.workspace_id = :workspaceId',
        { workspaceId: resolvedWorkspaceId },
      );
    }

    qb.andWhere('(user.email ILIKE :q OR user.full_name ILIKE :q)', {
      q: likePattern,
    });

    if (currentUserId) {
      qb.andWhere('user.id != :currentUserId', { currentUserId });
    }

    const users = await qb.take(safeLimit).getMany();

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      avatarUrl: u.avatar_url,
    }));
  }
}
