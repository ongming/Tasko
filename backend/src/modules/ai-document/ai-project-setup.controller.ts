import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Inject,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import {
  DocumentParserService,
  MAX_DOCUMENT_SIZE_BYTES,
} from './document-parser.service.js';
import {
  AI_SERVICE,
  type AiProjectSetupSuggestion,
  type IAiService,
} from './interfaces/ai-service.interface.js';
import { SuggestProjectSetupDto } from './dto/suggest-project-setup.dto.js';

@Controller('ai-project-setup')
@UseGuards(JwtAuthGuard)
export class AiProjectSetupController {
  constructor(
    private readonly documentParser: DocumentParserService,
    @Inject(AI_SERVICE)
    private readonly aiService: IAiService,
  ) {}

  /**
   * Phân tích tài liệu và/hoặc mô tả dự án để đề xuất cấu hình dự án mới bằng AI
   * POST /api/v1/ai-project-setup/suggest
   */
  @Post('suggest')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_DOCUMENT_SIZE_BYTES },
    }),
  )
  async suggestProjectSetup(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: SuggestProjectSetupDto,
  ): Promise<AiProjectSetupSuggestion> {
    const projectName = typeof body?.projectName === 'string' ? body.projectName.trim() : '';
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';

    if (!file && !prompt) {
      throw new BadRequestException(
        'Vui lòng tải lên tài liệu hoặc nhập mô tả dự án để AI phân tích.',
      );
    }

    let documentText: string | undefined;
    let fileName: string | undefined;
    if (file) {
      const parsed = await this.documentParser.parseDocument(file);
      documentText = parsed.extractedText;
      fileName = parsed.fileName;
    }

    try {
      return await this.aiService.suggestProjectSetup({
        projectName: projectName || undefined,
        prompt: prompt || undefined,
        documentText,
        fileName,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối dịch vụ AI để phân tích cấu trúc dự án.';
      throw new BadGatewayException(message);
    }
  }
}
