import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { MIGRATIONS } from '../database/migrations/index.js';

function shouldEnableSsl(url?: string): boolean {
  if (process.env.DB_SSL === 'true') return true;
  if (process.env.DB_SSL === 'false') return false;
  if (!url) return false;
  return !/localhost|127\.0\.0\.1/i.test(url);
}

export const databaseConfig = registerAs(
  'database',
  (): TypeOrmModuleOptions => {
    const isProduction = process.env.NODE_ENV === 'production';
    const isTest = process.env.NODE_ENV === 'test';
    // Cấm tuyệt đối TypeORM synchronize ở môi trường production/test; quản trị schema bằng Migrations
    const synchronize = !isProduction && !isTest && process.env.DB_SYNC === 'true';

    const databaseUrl = process.env.DATABASE_URL?.trim();
    const useDatabaseUrl =
      Boolean(databaseUrl) &&
      (isProduction || process.env.DB_USE_URL === 'true' || !process.env.DB_HOST);

    if (useDatabaseUrl && databaseUrl) {
      return {
        type: 'postgres',
        url: databaseUrl,
        ssl: shouldEnableSsl(databaseUrl)
          ? { rejectUnauthorized: false }
          : false,
        autoLoadEntities: true,
        migrations: MIGRATIONS,
        migrationsTableName: 'migrations',
        synchronize,
      };
    }

    return {
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_DATABASE || 'tasko_db',
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      autoLoadEntities: true,
      migrations: MIGRATIONS,
      migrationsTableName: 'migrations',
      synchronize,
    };
  },
);
