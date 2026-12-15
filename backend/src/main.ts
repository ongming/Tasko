import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule, ObserveInstrument } from './app.module.js';
import { TransformInterceptor } from './common/interceptors/transform.interceptor.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

function resolveCorsOrigins(): string[] {
  const fromEnv = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV === 'production' && fromEnv.length > 0) {
    return Array.from(new Set(fromEnv));
  }

  return Array.from(
    new Set([...fromEnv, 'http://localhost:5173', 'http://127.0.0.1:5173']),
  );
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
  });

  // Tin cậy reverse proxy (Azure Container Apps / Traefik / Nginx) để đọc đúng IP thật & HTTPS
  app.set('trust proxy', 1);

  // 0. Bảo mật HTTP Security Headers qua Helmet
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // 1. Cho phép đọc và ghi HttpOnly Cookie (dành cho Refresh Token)
  app.use(cookieParser());

  // 2. Cấu hình CORS theo biến môi trường FRONTEND_URL và cho phép header ngữ cảnh Workspace
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Workspace-Slug',
      'X-Workspace-Id',
    ],
  });

  // 3. Tiền tố toàn cục cho các API: /api/v1/...
  app.setGlobalPrefix('api/v1');

  // 4. ValidationPipe toàn cục theo chuẩn AGENT.md
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // 5. Interceptor định dạng response thành công: { statusCode, message, data }
  app.useGlobalInterceptors(new TransformInterceptor());

  // 6. Filter định dạng response lỗi: { statusCode, message, data: null }
  app.useGlobalFilters(new HttpExceptionFilter());

  // 7. Hỗ trợ graceful shutdown khi nhận SIGTERM / SIGINT
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 Tasko Backend đang chạy tại: http://localhost:${port}/api/v1`);
}

await bootstrap();
