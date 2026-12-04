import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { vi, type Mocked } from 'vitest';
import { AiProjectSetupController } from './ai-project-setup.controller.js';
import type { DocumentParserService } from './document-parser.service.js';
import type {
  AiProjectSetupSuggestion,
  IAiService,
} from './interfaces/ai-service.interface.js';

describe('AiProjectSetupController', () => {
  const mockSuggestion: AiProjectSetupSuggestion = {
    projectName: 'Hệ thống CRM Thông minh',
    method: 'scrum',
    workflow: [
      { label: 'Cần làm', category: 'TODO' },
      { label: 'Đang phát triển', category: 'IN_PROGRESS' },
      { label: 'Hoàn thành', category: 'DONE' },
    ],
    workTypes: [
      { label: 'Module', iconKey: 'Package', isModule: true },
      { label: 'Tính năng', iconKey: 'Sparkles' },
      { label: 'Lỗi', iconKey: 'Bug' },
    ],
  };

  let documentParser: Mocked<Pick<DocumentParserService, 'parseDocument'>>;
  let aiService: Mocked<Pick<IAiService, 'suggestProjectSetup' | 'extractTasksFromText'>>;
  let controller: AiProjectSetupController;

  beforeEach(() => {
    documentParser = {
      parseDocument: vi.fn(),
    };
    aiService = {
      extractTasksFromText: vi.fn(),
      suggestProjectSetup: vi.fn().mockResolvedValue(mockSuggestion),
    };
    controller = new AiProjectSetupController(
      documentParser as unknown as DocumentParserService,
      aiService as unknown as IAiService,
    );
  });

  it('ném BadRequestException khi không có cả file lẫn prompt', async () => {
    await expect(
      controller.suggestProjectSetup(undefined, { projectName: 'CRM', prompt: '   ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(aiService.suggestProjectSetup).not.toHaveBeenCalled();
  });

  it('trích xuất văn bản từ file và gọi aiService.suggestProjectSetup', async () => {
    const mockFile = {
      originalname: 'spec.md',
      mimetype: 'text/markdown',
      size: 120,
      buffer: Buffer.from('# Spec CRM'),
    } as Express.Multer.File;

    documentParser.parseDocument.mockResolvedValue({
      fileName: 'spec.md',
      fileType: 'md' as never,
      fileSize: 120,
      extractedText: '# Spec CRM',
      extractedTextPreview: '# Spec CRM',
    });

    const result = await controller.suggestProjectSetup(mockFile, {
      projectName: 'CRM',
      prompt: 'Xây dựng CRM quản lý khách hàng',
    });

    expect(documentParser.parseDocument).toHaveBeenCalledWith(mockFile);
    expect(aiService.suggestProjectSetup).toHaveBeenCalledWith({
      projectName: 'CRM',
      prompt: 'Xây dựng CRM quản lý khách hàng',
      documentText: '# Spec CRM',
      fileName: 'spec.md',
    });
    expect(result).toEqual(mockSuggestion);
  });

  it('chuyển lỗi từ AI service thành BadGatewayException', async () => {
    aiService.suggestProjectSetup.mockRejectedValue(new Error('Gemini timeout'));

    await expect(
      controller.suggestProjectSetup(undefined, { prompt: 'App bán hàng' }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
