import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000, fileParallelism: false, env: { DATABASE_URL: 'postgresql://unused@127.0.0.1:1/unused' } } });
