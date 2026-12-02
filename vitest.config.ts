/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    // Load @testing-library/preact through Vite like the app code, so both share one copy of
    // Preact (on Windows a lowercase drive letter in the working directory otherwise yields two)
    server: {
      deps: {
        inline: ['@testing-library/preact'],
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      reportsDirectory: './coverage',
      exclude: [
        'node_modules/',
        'dist/',
        'coverage/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/test/**',
        '**/e2e/**',
        '**/__tests__/**',
        '**/mocks/**',
        'supabase/functions/**',
        'wordpress-plugin/**',
      ],
      thresholds: {
        global: {
          branches: 80,
          functions: 80,
          lines: 80,
          statements: 80,
        },
        './apps/widget/src/**': {
          branches: 95,
          functions: 95,
          lines: 95,
          statements: 95,
        },
        './packages/shared/src/**': {
          branches: 85,
          functions: 85,
          lines: 85,
          statements: 85,
        },
      },
    },
    include: ['**/__tests__/**/*.test.{js,ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/e2e/**'],
  },
});