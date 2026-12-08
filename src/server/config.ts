import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../..');

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export const config = {
  root,
  publicDir: join(root, 'public'),
  dataDir: join(root, 'data'),
  dbPath: process.env.MATHQUEST_DB ?? join(root, 'data', 'mathquest.db'),
  port: intFromEnv('PORT', 3000),
  host: process.env.HOST ?? '0.0.0.0',
  sessionTtlDays: intFromEnv('SESSION_TTL_DAYS', 30),
  isTest: process.env.NODE_ENV === 'test' || process.env.MATHQUEST_TEST === '1',
} as const;

export type AppConfig = typeof config;
