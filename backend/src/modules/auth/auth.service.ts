import {
  Injectable,
  Inject,
  Logger,
  UnauthorizedException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron } from '@nestjs/schedule';
import { Repository, DataSource, LessThan } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcrypt';
import { createHash, randomBytes, randomInt } from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { User } from './entities/user.entity.js';
import { Session } from './entities/session.entity.js';
import { EmailVerification } from './entities/email-verification.entity.js';
import { PasswordResetToken } from './entities/password-reset-token.entity.js';
import type { IMailService } from '../mail/interfaces/mail-service.interface.js';
import { MAIL_SERVICE } from '../mail/interfaces/mail-service.interface.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';

export interface AuthTokensResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    full_name: string;
    avatar_url: string | null;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly googleClient: OAuth2Client;

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,

    @InjectRepository(EmailVerification)
    private readonly emailVerificationRepository: Repository<EmailVerification>,

    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokenRepository: Repository<PasswordResetToken>,

    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,

    @Inject(MAIL_SERVICE)
    private readonly mailService: IMailService,
  ) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    this.googleClient = new OAuth2Client(clientId);
  }

  /**
   * Chuẩn hóa địa chỉ email: bỏ khoảng trắng 2 đầu và chuyển về chữ thường
   */
  private normalizeEmail(email: string): string {
    return (email || '').trim().toLowerCase();
  }

  /**
   * Hàm tiện ích: Băm Token bằng thuật toán SHA-256
   */
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /**
   * Băm OTP gắn chặt với userId (chống đụng độ mã OTP 6 chữ số giữa các user khác nhau)
   */
  private hashOtp(userId: string, otp: string): string {
    return createHash('sha256').update(`${userId}:${otp.trim()}`).digest('hex');
  }

  /**
   * Cron job dọn định kỳ các bản ghi hết hạn trong sessions, email_verifications và password_reset_tokens (03:00 sáng giờ VN)
   */
  @Cron('0 3 * * *', { timeZone: 'Asia/Ho_Chi_Minh' })
  async cleanupExpiredAuthRecords(): Promise<{
    deletedSessions: number;
    deletedEmailVerifications: number;
    deletedPasswordResetTokens: number;
  }> {
    const now = new Date();
    const [sessionsRes, verificationsRes, resetTokensRes] = await Promise.all([
      this.sessionRepository.delete({ expires_at: LessThan(now) }),
      this.emailVerificationRepository.delete({ expires_at: LessThan(now) }),
      this.passwordResetTokenRepository.delete({ expires_at: LessThan(now) }),
    ]);

    const deletedSessions = sessionsRes?.affected ?? 0;
    const deletedEmailVerifications = verificationsRes?.affected ?? 0;
    const deletedPasswordResetTokens = resetTokensRes?.affected ?? 0;

    if (deletedSessions + deletedEmailVerifications + deletedPasswordResetTokens > 0) {
      this.logger.log(
        `Đã dọn bản ghi Auth hết hạn: ${deletedSessions} sessions, ${deletedEmailVerifications} email_verifications, ${deletedPasswordResetTokens} password_reset_tokens.`,
      );
    }

    return {
      deletedSessions,
      deletedEmailVerifications,
      deletedPasswordResetTokens,
    };
  }

  /**
   * 1. ĐĂNG KÝ TÀI KHOẢN MỚI (Tạo tài khoản chưa kích hoạt & Gửi email)
   * Sử dụng Database Transaction để đảm bảo tính trọn vẹn (Atomic)
   */
  async register(
    registerDto: RegisterDto,
  ): Promise<{ id: string; email: string; full_name: string; message: string }> {
    const email = this.normalizeEmail(registerDto.email);
    const { password, full_name } = registerDto;

    // Kiểm tra xem email đã tồn tại trong CSDL chưa
    const existingUser = await this.userRepository.findOne({ where: { email } });
    if (existingUser) {
      throw new ConflictException('Địa chỉ email này đã được sử dụng!');
    }

    // Băm mật khẩu bằng thuật toán bcrypt (salt rounds = 10)
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);

    // Tạo Token kích hoạt ngẫu nhiên an toàn (32 bytes hex)
    const rawVerificationToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawVerificationToken);

    // Thời hạn kích hoạt: 24 giờ
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    // Bọc trong TypeORM Transaction để tạo User và EmailVerification đồng thời
    const savedUser = await this.dataSource.transaction(async (manager) => {
      const newUser = manager.create(User, {
        email,
        password_hash,
        full_name: full_name.trim(),
        avatar_url: null,
        is_active: false,
      });
      const user = await manager.save(newUser);

      const verification = manager.create(EmailVerification, {
        token_hash: tokenHash,
        expires_at: expiresAt,
        user,
      });
      await manager.save(verification);

      return user;
    });

    // Gửi email kích hoạt (hoặc in ra terminal trong môi trường dev)
    await this.mailService.sendVerificationEmail(
      savedUser.email,
      savedUser.full_name,
      rawVerificationToken,
    );

    return {
      id: savedUser.id,
      email: savedUser.email,
      full_name: savedUser.full_name,
      message: 'Đăng ký thành công! Vui lòng kiểm tra email để kích hoạt tài khoản của bạn.',
    };
  }

  /**
   * 1.1. XÁC THỰC EMAIL (Kích hoạt tài khoản khi nhấn vào link — bọc trong Transaction nguyên tử)
   */
  async verifyEmail(rawToken: string): Promise<{ success: boolean; message: string }> {
    if (!rawToken) {
      throw new BadRequestException('Mã kích hoạt không hợp lệ!');
    }

    const tokenHash = this.hashToken(rawToken);
    const outcome = await this.dataSource.transaction<
      | { ok: true }
      | { ok: false; error: BadRequestException }
    >(async (manager) => {
      const verification = await manager.findOne(EmailVerification, {
        where: { token_hash: tokenHash },
        lock: { mode: 'pessimistic_write' },
      });

      if (!verification) {
        return {
          ok: false,
          error: new BadRequestException('Mã kích hoạt không tồn tại hoặc đã được sử dụng!'),
        };
      }

      // Kiểm tra hết hạn 24 giờ (commit việc xóa token hết hạn trước khi ném lỗi)
      if (new Date() > new Date(verification.expires_at)) {
        await manager.delete(EmailVerification, verification.id);
        return {
          ok: false,
          error: new BadRequestException(
            'Mã kích hoạt đã hết hạn! Vui lòng yêu cầu gửi lại email mới.',
          ),
        };
      }

      const user =
        verification.user ??
        (await manager.findOne(User, { where: { id: verification.user_id } }));
      if (!user) {
        await manager.delete(EmailVerification, verification.id);
        return {
          ok: false,
          error: new BadRequestException('Mã kích hoạt không tồn tại hoặc đã được sử dụng!'),
        };
      }

      user.is_active = true;
      await manager.save(User, user);
      await manager.delete(EmailVerification, verification.id);
      return { ok: true };
    });

    if (!outcome.ok) {
      throw outcome.error;
    }

    return {
      success: true,
      message: 'Kích hoạt tài khoản thành công! Bây giờ bạn đã có thể đăng nhập vào Tasko.',
    };
  }

  /**
   * 1.2. GỬI LẠI EMAIL KÍCH HOẠT (Luôn trả phản hồi trung tính 200 để chống User/Status Enumeration)
   */
  async resendVerificationEmail(email: string): Promise<{ message: string }> {
    const normalizedEmail = this.normalizeEmail(email);
    const neutralMessage = {
      message:
        'Nếu địa chỉ email tồn tại và chưa được kích hoạt trong hệ thống, liên kết kích hoạt mới đã được gửi.',
    };

    const user = await this.userRepository.findOne({ where: { email: normalizedEmail } });
    // Chống Enumeration: KHÔNG tiết lộ email chưa tồn tại hay đã kích hoạt
    if (!user || user.is_active) {
      return neutralMessage;
    }

    // Xóa các mã kích hoạt cũ chưa dùng và tạo mã mới trong Transaction
    const rawVerificationToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawVerificationToken);

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(EmailVerification, { user_id: user.id });
      const verification = manager.create(EmailVerification, {
        token_hash: tokenHash,
        expires_at: expiresAt,
        user,
      });
      await manager.save(EmailVerification, verification);
    });

    // Gửi email
    await this.mailService.sendVerificationEmail(
      user.email,
      user.full_name,
      rawVerificationToken,
    );

    return neutralMessage;
  }

  /**
   * 2. ĐĂNG NHẬP (Tạo Access Token + Refresh Token + Lưu Session)
   */
  async login(loginDto: LoginDto): Promise<AuthTokensResult> {
    const email = this.normalizeEmail(loginDto.email);
    const { password } = loginDto;

    // Tìm User theo email (chọn rõ password_hash vì cột đặt select: false)
    const user = await this.userRepository.findOne({
      where: { email },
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
    if (!user) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác!');
    }

    if (!user.is_active) {
      throw new ForbiddenException(
        'Tài khoản của bạn chưa được kích hoạt! Vui lòng kiểm tra email để kích hoạt tài khoản trước khi đăng nhập.',
      );
    }

    if (!user.password_hash) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác!');
    }

    // So sánh mật khẩu người dùng nhập với password_hash trong database
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác!');
    }

    // Cấp cặp Token và tạo Session phiên đăng nhập
    return this.createSessionAndTokens(user);
  }

  /**
   * 2.1. ĐĂNG NHẬP / ĐĂNG KÝ BẰNG GOOGLE (Hỗ trợ cả ID Token và Access Token)
   */
  async googleLogin(params: { credential?: string; accessToken?: string }): Promise<AuthTokensResult> {
    const { credential, accessToken } = params;
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');

    let rawEmail: string | undefined;
    let name: string | undefined;
    let picture: string | undefined;

    // Cách 1: Xác thực qua Google ID Token (Credential)
    if (credential) {
      try {
        const ticket = await this.googleClient.verifyIdToken({
          idToken: credential,
          audience: clientId,
        });
        const payload = ticket.getPayload();
        if (!payload?.email_verified) {
          throw new UnauthorizedException('Email tài khoản Google này chưa được xác minh chính chủ!');
        }
        rawEmail = payload?.email;
        name = payload?.name;
        picture = payload?.picture;
      } catch (err: any) {
        if (err instanceof UnauthorizedException) throw err;
        throw new UnauthorizedException('Mã xác thực Google không hợp lệ hoặc đã hết hạn!');
      }
    }
    // Cách 2: Xác thực qua Google Access Token (đối chiếu aud/azp khớp GOOGLE_CLIENT_ID chống Token Substitution)
    else if (accessToken) {
      try {
        if (clientId) {
          const tokenInfoRes = await fetch(
            `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
          );
          if (!tokenInfoRes.ok) {
            throw new UnauthorizedException('Mã xác thực Google không hợp lệ hoặc đã hết hạn!');
          }
          const tokenInfo: any = await tokenInfoRes.json();
          const tokenAudience = tokenInfo?.aud || tokenInfo?.azp;
          if (!tokenAudience || tokenAudience !== clientId) {
            throw new UnauthorizedException(
              'Mã xác thực Google không được cấp cho ứng dụng này!',
            );
          }
        }

        const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!response.ok) {
          throw new UnauthorizedException('Không thể xác thực với Google!');
        }
        const data: any = await response.json();
        if (!data?.email_verified) {
          throw new UnauthorizedException('Email tài khoản Google này chưa được xác minh chính chủ!');
        }
        rawEmail = data.email;
        name = data.name;
        picture = data.picture;
      } catch (err: any) {
        if (err instanceof UnauthorizedException) throw err;
        throw new UnauthorizedException('Không thể lấy thông tin người dùng từ Google!');
      }
    } else {
      throw new BadRequestException('Vui lòng cung cấp mã xác thực từ Google!');
    }

    const email = this.normalizeEmail(rawEmail || '');
    if (!email) {
      throw new BadRequestException('Không thể lấy thông tin email từ tài khoản Google!');
    }

    // 1. Tìm User theo email đã chuẩn hóa trong CSDL
    let user = await this.userRepository.findOne({ where: { email } });

    if (!user) {
      // Tài khoản tạo qua Google OAuth để password_hash = null để hasPassword = false chính xác
      user = this.userRepository.create({
        email,
        full_name: name?.trim() || 'Người dùng Google',
        password_hash: null,
        avatar_url: picture || null,
        is_active: true, // Google đã xác minh email, tài khoản kích hoạt ngay lập tức
      });
      user = await this.userRepository.save(user);
    } else {
      // Người dùng đã có tài khoản: kích hoạt nếu chưa và cập nhật avatar nếu chưa có
      let needsUpdate = false;
      if (!user.is_active) {
        user.is_active = true;
        needsUpdate = true;
      }
      if (!user.avatar_url && picture) {
        user.avatar_url = picture;
        needsUpdate = true;
      }
      if (needsUpdate) {
        user = await this.userRepository.save(user);
      }
    }

    // 2. Tạo Session và cấp cặp Token JWT đồng bộ
    return this.createSessionAndTokens(user);
  }

  /**
   * 3. LÀM MỚI TOKEN (Session ID Tracking, Pessimistic Lock, Active Check & Token Reuse Detection)
   * Token trong Cookie có định dạng: `${sessionId}.${rawToken}`
   */
  async refreshToken(rawCookieValue: string): Promise<AuthTokensResult> {
    if (!rawCookieValue || !rawCookieValue.includes('.')) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ hoặc đã hết hạn!');
    }

    const [sessionId, rawToken] = rawCookieValue.split('.');
    if (!sessionId || !rawToken) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ!');
    }

    const incomingHash = this.hashToken(rawToken);

    const outcome = await this.dataSource.transaction<
      | { ok: true; data: AuthTokensResult }
      | { ok: false; error: UnauthorizedException }
    >(async (manager) => {
      // Khóa dòng Session riêng (không LEFT JOIN) để tránh lỗi PostgreSQL FOR UPDATE trên outer join
      const session = await manager.findOne(Session, {
        where: { id: sessionId },
        lock: { mode: 'pessimistic_write' },
      });

      // Trường hợp 1: Session không tồn tại (đã logout hoặc đã bị hủy)
      if (!session) {
        return {
          ok: false,
          error: new UnauthorizedException('Phiên đăng nhập không tồn tại hoặc đã đăng xuất!'),
        };
      }

      // Trường hợp 2: BẮT QUẢ TANG TÁI SỬ DỤNG TRÁI PHÉP (TOKEN REUSE DETECTION)
      // Commit lệnh xóa phiên rồi mới ném lỗi ở ngoài Transaction để không bị rollback
      if (session.refresh_token_hash !== incomingHash) {
        await manager.delete(Session, session.id);
        return {
          ok: false,
          error: new UnauthorizedException('Cảnh báo: Phiên làm việc đã bị hủy bỏ !'),
        };
      }

      // Trường hợp 3: Hết hạn phiên (quá 7 ngày)
      if (new Date() > new Date(session.expires_at)) {
        await manager.delete(Session, session.id);
        return {
          ok: false,
          error: new UnauthorizedException('Phiên đăng nhập đã hết hạn! Vui lòng đăng nhập lại.'),
        };
      }

      // Trường hợp 4: Kiểm tra trạng thái hoạt động của User
      const user =
        session.user ?? (await manager.findOne(User, { where: { id: session.user_id } }));
      if (!user || !user.is_active) {
        await manager.delete(Session, session.id);
        return {
          ok: false,
          error: new UnauthorizedException(
            'Tài khoản chưa được kích hoạt hoặc đã bị vô hiệu hóa!',
          ),
        };
      }

      // Trường hợp 5: HỢP LỆ 100% -> XOAY VÒNG TOKEN (In-place update)
      const newRawToken = randomBytes(64).toString('hex');
      const newExpiresAt = new Date();
      newExpiresAt.setDate(newExpiresAt.getDate() + 7);

      session.refresh_token_hash = this.hashToken(newRawToken);
      session.expires_at = newExpiresAt;
      await manager.save(Session, session);

      const payload = { sub: user.id, email: user.email };
      const accessToken = this.jwtService.sign(payload);

      return {
        ok: true,
        data: {
          accessToken,
          refreshToken: `${session.id}.${newRawToken}`,
          user: {
            id: user.id,
            email: user.email,
            full_name: user.full_name,
            avatar_url: user.avatar_url,
          },
        },
      };
    });

    if (!outcome.ok) {
      throw outcome.error;
    }

    return outcome.data;
  }

  /**
   * 4. ĐĂNG XUẤT (Xóa cứng Session khỏi bảng sessions)
   */
  async logout(rawCookieValue: string): Promise<{ success: boolean }> {
    if (!rawCookieValue) {
      return { success: true };
    }

    const [sessionId] = rawCookieValue.split('.');
    if (sessionId) {
      await this.sessionRepository.delete(sessionId);
    }

    return { success: true };
  }

  /**
   * 5. HELPER: Tạo Access Token, Refresh Token ngẫu nhiên và lưu Session
   */
  private async createSessionAndTokens(user: User): Promise<AuthTokensResult> {
    // 1. Tạo Access Token (hạn 15m)
    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload);

    // 2. Tạo Refresh Token ngẫu nhiên (chuỗi an toàn 64 bytes hex)
    const rawRefreshToken = randomBytes(64).toString('hex');
    const refreshHash = this.hashToken(rawRefreshToken);

    // 3. Thời gian hết hạn (mặc định 7 ngày)
    const expiresDays = 7;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + expiresDays);

    // 4. Lưu Session mới vào database
    const session = this.sessionRepository.create({
      refresh_token_hash: refreshHash,
      expires_at: expiresAt,
      user,
    });
    const savedSession = await this.sessionRepository.save(session);

    return {
      accessToken,
      refreshToken: `${savedSession.id}.${rawRefreshToken}`,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        avatar_url: user.avatar_url,
      },
    };
  }

  /**
   * Helper tìm user theo ID (dùng cho JWT Strategy xác thực request)
   */
  async findUserById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id, is_active: true } });
  }

  /**
   * 5. QUÊN MẬT KHẨU — Sinh OTP gắn theo userId & gửi email
   */
  async forgotPassword(email: string): Promise<{ message: string }> {
    const normalizedEmail = this.normalizeEmail(email);
    const genericMessage = {
      message:
        'Nếu địa chỉ email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi đến hộp thư của bạn.',
    };

    const user = await this.userRepository.findOne({ where: { email: normalizedEmail } });
    // Chống User Enumeration: trả về message chung dù user không tồn tại hoặc không active
    if (!user || !user.is_active) {
      return genericMessage;
    }

    // Sinh OTP ngẫu nhiên an toàn mật mã 6 chữ số (CSPRNG) và băm kèm user.id
    const otp = randomInt(100000, 1000000).toString();
    const otpHash = this.hashOtp(user.id, otp);

    // Thời hạn 15 phút
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15);

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(PasswordResetToken, { user_id: user.id });
      const resetToken = manager.create(PasswordResetToken, {
        otp_hash: otpHash,
        expires_at: expiresAt,
        is_used: false,
        user,
      });
      await manager.save(PasswordResetToken, resetToken);
    });

    // Gửi email OTP
    await this.mailService.sendPasswordResetOtpEmail(user.email, user.full_name, otp);

    return genericMessage;
  }

  /**
   * 5.1. XÁC THỰC OTP ĐẶT LẠI MẬT KHẨU
   */
  async verifyOtp(email: string, otp: string): Promise<{ valid: boolean; message: string }> {
    const normalizedEmail = this.normalizeEmail(email);
    const user = await this.userRepository.findOne({ where: { email: normalizedEmail } });
    if (!user) {
      throw new BadRequestException('OTP không hợp lệ hoặc đã hết hạn!');
    }

    const otpHash = this.hashOtp(user.id, otp);
    const resetToken = await this.passwordResetTokenRepository.findOne({
      where: { otp_hash: otpHash, user_id: user.id, is_used: false },
    });

    if (!resetToken) {
      throw new BadRequestException('OTP không hợp lệ hoặc đã hết hạn!');
    }

    if (new Date() > new Date(resetToken.expires_at)) {
      throw new BadRequestException('Mã OTP đã hết hạn! Vui lòng yêu cầu gửi lại mã mới.');
    }

    return { valid: true, message: 'OTP hợp lệ' };
  }

  /**
   * 5.2. ĐẶT LẠI MẬT KHẨU (Reset Password — bọc trong Transaction nguyên tử + thu hồi toàn bộ phiên cũ)
   */
  async resetPassword(
    email: string,
    otp: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const normalizedEmail = this.normalizeEmail(email);
    const user = await this.userRepository.findOne({ where: { email: normalizedEmail } });
    if (!user) {
      throw new BadRequestException('OTP không hợp lệ hoặc đã hết hạn!');
    }

    const otpHash = this.hashOtp(user.id, otp);
    const saltRounds = 10;
    const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

    await this.dataSource.transaction(async (manager) => {
      const resetToken = await manager.findOne(PasswordResetToken, {
        where: { otp_hash: otpHash, user_id: user.id, is_used: false },
        lock: { mode: 'pessimistic_write' },
      });

      if (!resetToken) {
        throw new BadRequestException('OTP không hợp lệ hoặc đã hết hạn!');
      }

      if (new Date() > new Date(resetToken.expires_at)) {
        throw new BadRequestException('Mã OTP đã hết hạn! Vui lòng yêu cầu gửi lại mã mới.');
      }

      user.password_hash = newPasswordHash;
      await manager.save(User, user);

      resetToken.is_used = true;
      await manager.save(PasswordResetToken, resetToken);

      // Vô hiệu hóa TẤT CẢ sessions của user để bắt buộc đăng nhập lại
      await manager.delete(Session, { user_id: user.id });
    });

    return { message: 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.' };
  }
}
