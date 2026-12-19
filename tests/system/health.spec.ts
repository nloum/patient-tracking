import { test } from '@playwright/test';
import { apiSurface, browserSurface } from './surfaces';

for (const [name, surface] of Object.entries({
  API: test.extend<{ surface: ReturnType<typeof apiSurface> }>({
    surface: async ({ request }, use) => {
      await use(apiSurface(request));
    },
  }),
  browser: test.extend<{ surface: ReturnType<typeof browserSurface> }>({
    surface: async ({ page }, use) => {
      await use(browserSurface(page));
    },
  }),
})) {
  surface(
    `patient tracking is online through the ${name}`,
    async ({ surface }) => {
      await surface.expectOnline();
    },
  );
}
