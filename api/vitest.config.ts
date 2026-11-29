import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['test/global-setup.ts'],
    // Las pruebas de integración comparten el Supabase local: se ejecutan en serie.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
