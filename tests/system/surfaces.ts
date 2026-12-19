import { expect, type APIRequestContext, type Page } from '@playwright/test';

export function apiSurface(request: APIRequestContext) {
  return {
    async expectOnline() {
      const response = await request.get('/api/v1/health');
      expect(response.ok()).toBe(true);
      expect(await response.json()).toEqual({ status: 'ok' });
    },
  };
}

export function browserSurface(page: Page) {
  return {
    async expectOnline() {
      await page.goto('/');
      await expect(page.getByRole('status')).toHaveText('API is online');
    },
  };
}
