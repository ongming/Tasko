import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { MIGRATIONS } from '../database/migrations/index.js';

export const databaseConfig = registerAs(
  'database',
  (): TypeOrmModuleOptions => {
    const isProduction = process.env.NODE_ENV === 'production';
    const isTest = process.env.NODE_ENV === 'test';
    // Cấm tuyệt đối TypeORM synchronize ở môi trường production/test; quản trị schema bằng Migrations
    const synchronize = !isProduction && !isTest && process.env.DB_SYNC === 'true';

    return {
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_DATABASE || 'tasko_db',
      autoLoadEntities: true,
      migrations: MIGRATIONS,
      migrationsTableName: 'migrations',
      synchronize,
    };
  },
);
