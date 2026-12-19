import { defineConfig } from '@playwright/test';

export default defineConfig({
  testMatch: '**/*.spec.ts',
  projects: [
    {
      name: 'seeded reads',
      testIgnore: '**/patient-writes.spec.ts',
    },
    {
      name: 'patient writes',
      testMatch: '**/patient-writes.spec.ts',
      dependencies: ['seeded reads'],
    },
  ],
  use: {
    baseURL: process.env.SYSTEM_BASE_URL ?? 'http://127.0.0.1:5173',
  },
});
