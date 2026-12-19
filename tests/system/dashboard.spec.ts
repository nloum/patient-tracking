import { test } from '@playwright/test';
import { browserSurface } from './surfaces';

test('opens patients from the dashboard card and header navigation', async ({
  page,
}) => {
  await browserSurface(page).expectDashboardNavigation();
});
