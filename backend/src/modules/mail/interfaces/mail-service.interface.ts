export const MAIL_SERVICE = 'MAIL_SERVICE';

export interface MailSendResult {
  sent: boolean;
  error?: string;
}

export interface DueSoonTaskEmailItem {
  taskKey: string;
  title: string;
  projectName: string;
  dueDateLabel: string;
  url?: string;
}

export interface TaskAssignedEmailInput {
  to: string;
  assigneeName: string;
  taskKey: string;
  title: string;
  projectName: string;
  dueDateLabel?: string;
  url?: string;
}

export interface IMailService {
  /**
   * Gửi email xác thực kèm link kích hoạt tài khoản
   * @param to Địa chỉ email người nhận
   * @param name Tên người dùng hiển thị
   * @param token Mã kích hoạt an toàn (raw verification token)
   */
  sendVerificationEmail(to: string, name: string, token: string): Promise<void>;

  /**
   * Gửi email chứa mã OTP để đặt lại mật khẩu
   * @param to Địa chỉ email người nhận
   * @param name Tên người dùng hiển thị
   * @param otp Mã OTP 6 chữ số
   */
  sendPasswordResetOtpEmail(to: string, name: string, otp: string): Promise<void>;

  /**
   * Gửi email tổng hợp nhắc nhở các công việc sắp hết hạn hoặc quá hạn
   */
  sendDueSoonDigestEmail(
    to: string,
    name: string,
    tasks: DueSoonTaskEmailItem[],
  ): Promise<MailSendResult>;

  /**
   * Gửi email thông báo khi người dùng được giao công việc mới
   */
  sendTaskAssignedEmail(input: TaskAssignedEmailInput): Promise<MailSendResult>;
}
