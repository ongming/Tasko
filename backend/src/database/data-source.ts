import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { MIGRATIONS } from './migrations/index.js';

function loadDotEnvIfPresent(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] === undefined) {
      process.env[key] = rawValue.replace(/^['"]|['"]$/g, '').trim();
    }
  }
}

loadDotEnvIfPresent();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isCompiledJs = __filename.endsWith('.js');
const entityExt = isCompiledJs ? 'js' : 'ts';

const isProduction = process.env.NODE_ENV === 'production';
// Ưu tiên kết nối trực tiếp (unpooled) cho Migration theo khuyến nghị Neon
const directUrl =
  process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.DATABASE_URL?.trim();
const useDatabaseUrl =
  Boolean(directUrl) &&
  (isProduction || process.env.DB_USE_URL === 'true' || !process.env.DB_HOST);
const enableSsl =
  process.env.DB_SSL === 'true' ||
  (process.env.DB_SSL !== 'false' &&
    useDatabaseUrl &&
    Boolean(directUrl) &&
    !/localhost|127\.0\.0\.1/i.test(directUrl!));

export const dataSourceOptions: DataSourceOptions =
  useDatabaseUrl && directUrl
    ? {
        type: 'postgres',
        url: directUrl,
        ssl: enableSsl ? { rejectUnauthorized: false } : false,
        entities: [path.resolve(__dirname, `../modules/**/*.entity.${entityExt}`)],
        migrations: MIGRATIONS,
        migrationsTableName: 'migrations',
        synchronize: false,
      }
    : {
        type: 'postgres',
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432', 10),
        username: process.env.DB_USERNAME || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_DATABASE || 'tasko_db',
        ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
        entities: [path.resolve(__dirname, `../modules/**/*.entity.${entityExt}`)],
        migrations: MIGRATIONS,
        migrationsTableName: 'migrations',
        synchronize: false,
      };

const AppDataSource = new DataSource(dataSourceOptions);

export default AppDataSource;
