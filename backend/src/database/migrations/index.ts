import type { MigrationInterface } from 'typeorm';
import { P1SchemaHardening1765350000000 } from './1765350000000-P1SchemaHardening.js';

type MigrationConstructor = new () => MigrationInterface;

export const MIGRATIONS: MigrationConstructor[] = [
  P1SchemaHardening1765350000000,
];
