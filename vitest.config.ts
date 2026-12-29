import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const rootDir = __dirname;

export default defineConfig({
  resolve: {
    alias: {
      '@torn-travel/core': path.resolve(rootDir, 'packages/core/src/index.ts'),
      '@': path.resolve(rootDir, 'apps/web/src'),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov'],
      include: [
        'packages/core/src/**/*.ts',
        'apps/worker/src/**/*.ts',
        'apps/web/src/lib/**/*.ts',
        'apps/web/src/app/api/**/*.ts',
        'apps/web/src/components/CapacityModal.tsx',
        'apps/web/src/components/FiltersPanel.tsx',
        'apps/web/src/components/PrivacyBanner.tsx',
        'apps/web/src/components/SettingsPanel.tsx',
        'apps/web/src/components/SiteFooter.tsx',
        'apps/web/src/components/TornTravelApp.tsx',
        'apps/web/src/components/TravelPlanView.tsx',
      ],
      exclude: [
        '**/*.d.ts',
        '**/types.ts',
        'packages/core/src/index.ts',
        'apps/web/src/lib/supabase-server.ts',
        'apps/web/src/lib/ui-tokens.ts',
      ],
      // Enforced healthy baseline across core algorithms, Worker backend, and Web UI/UX.
      thresholds: {
        lines: 80,
        functions: 75,
        statements: 78,
        branches: 65,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: [
            'packages/core/tests/**/*.spec.ts',
            'apps/worker/tests/**/*.spec.ts',
            'apps/web/tests/lib.spec.ts',
          ],
          restoreMocks: true,
          clearMocks: true,
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'ui',
          environment: 'jsdom',
          setupFiles: ['./vitest.setup.ts'],
          include: ['apps/web/tests/**/*.spec.tsx'],
          restoreMocks: true,
          clearMocks: true,
        },
      },
    ],
  },
});
