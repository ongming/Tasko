import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { MailService } from './mail.service.js';

vi.mock('nodemailer', () => ({
  default: {
    createTransport: vi.fn(),
  },
}));

describe('MailService - Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ép kiểu SMTP_PORT từ chuỗi "465" sang số và bật secure: true', () => {
    const createTransportMock = vi.mocked(nodemailer.createTransport);
    createTransportMock.mockReturnValue({ sendMail: vi.fn() } as any);

    const config = {
      get: vi.fn((key: string, defaultVal?: unknown) => {
        if (key === 'SMTP_HOST') return 'smtp-relay.brevo.com';
        if (key === 'SMTP_PORT') return '465';
        if (key === 'SMTP_USER') return 'user@brevo.com';
        if (key === 'SMTP_PASS') return 'secret-pass';
        return defaultVal;
      }),
    } as unknown as ConfigService;

    new MailService(config);

    expect(createTransportMock).toHaveBeenCalledWith({
      host: 'smtp-relay.brevo.com',
      port: 465,
      secure: true,
      auth: { user: 'user@brevo.com', pass: 'secret-pass' },
    });
  });

  it('trả về { sent: false, error } khi chưa cấu hình SMTP hoặc khi Brevo từ chối', async () => {
    const emptyConfig = {
      get: vi.fn((_key: string, defaultVal?: unknown) => defaultVal),
    } as unknown as ConfigService;
    const unconfiguredService = new MailService(emptyConfig);

    const res1 = await unconfiguredService.sendTaskAssignedEmail({
      to: 'dev@tasko.vn',
      assigneeName: 'Dev',
      taskKey: 'TSK-1',
      title: 'Fix mail',
      projectName: 'Tasko',
    });
    expect(res1.sent).toBe(false);
    expect(res1.error).toBeTruthy();

    const sendMailMock = vi.fn().mockRejectedValue(new Error('550 Sender not verified'));
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: sendMailMock } as any);
    const activeConfig = {
      get: vi.fn((key: string, defaultVal?: unknown) => {
        if (key === 'SMTP_USER') return 'user@brevo.com';
        if (key === 'SMTP_PASS') return 'secret';
        return defaultVal;
      }),
    } as unknown as ConfigService;

    const activeService = new MailService(activeConfig);
    const res2 = await activeService.sendDueSoonDigestEmail('dev@tasko.vn', 'Dev', [
      {
        taskKey: 'TSK-1',
        title: 'Task sắp hạn',
        projectName: 'Tasko',
        dueDateLabel: 'Hôm nay',
      },
    ]);
    expect(res2).toEqual({ sent: false, error: '550 Sender not verified' });
  });

  it('gửi email thành công và trả về { sent: true }', async () => {
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: 'msg-1' });
    vi.mocked(nodemailer.createTransport).mockReturnValue({ sendMail: sendMailMock } as any);

    const config = {
      get: vi.fn((key: string, defaultVal?: unknown) => {
        if (key === 'SMTP_USER') return 'user@brevo.com';
        if (key === 'SMTP_PASS') return 'secret';
        if (key === 'SMTP_FROM') return '"Tasko" <no-reply@tasko.vn>';
        return defaultVal;
      }),
    } as unknown as ConfigService;

    const service = new MailService(config);
    const res = await service.sendTaskAssignedEmail({
      to: 'dev@tasko.vn',
      assigneeName: 'Dev',
      taskKey: 'TSK-9',
      title: 'Triển khai SMTP',
      projectName: 'Tasko',
      dueDateLabel: '2026-12-06',
      url: 'http://localhost:5173/ws/TSK/board?taskId=1',
    });

    expect(res).toEqual({ sent: true });
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"Tasko" <no-reply@tasko.vn>',
        to: 'dev@tasko.vn',
        subject: '[Tasko] Bạn được giao việc [TSK-9] Triển khai SMTP',
      }),
    );
  });
});
