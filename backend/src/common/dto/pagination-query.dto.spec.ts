import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { describe, it, expect } from 'vitest';
import { PaginationQueryDto } from './pagination-query.dto.js';

describe('PaginationQueryDto', () => {
  it('chấp nhận page và limit hợp lệ', async () => {
    const dto = plainToInstance(PaginationQueryDto, { page: '2', limit: '50' });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
  });

  it('từ chối limit > 100', async () => {
    const dto = plainToInstance(PaginationQueryDto, { page: 1, limit: 101 });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('từ chối page < 1', async () => {
    const dto = plainToInstance(PaginationQueryDto, { page: 0, limit: 20 });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});
