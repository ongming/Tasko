import { registerAs } from '@nestjs/config';

function resolveJwtSecret(envName: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET', devFallback: string): string {
  const value = process.env[envName]?.trim();
  if (value) {
    return value;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`Thiếu biến môi trường bắt buộc ${envName} ở môi trường production!`);
  }
  return devFallback;
}

export const jwtConfig = registerAs('jwt', () => ({
  accessSecret: resolveJwtSecret('JWT_ACCESS_SECRET', 'tasko_dev_access_secret_only'),
  accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  refreshSecret: resolveJwtSecret('JWT_REFRESH_SECRET', 'tasko_dev_refresh_secret_only'),
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
}));
