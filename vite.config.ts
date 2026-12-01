import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: { copyPublicDir: false },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
