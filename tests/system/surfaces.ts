import { expect, type APIRequestContext, type Page } from '@playwright/test';

type PatientSummary = {
  id: string;
  given_names: string;
  family_name: string;
  birth_date: string;
  age: number;
  last_visit: string | null;
  status: string;
};

export function patientDisplayName(
  patient: Pick<PatientSummary, 'given_names' | 'family_name'>,
) {
  return [patient.given_names, patient.family_name].filter(Boolean).join(' ');
}

type PatientPage = { patients: PatientSummary[]; next_cursor: string | null };

export function apiSurface(request: APIRequestContext) {
  async function listPatients(pageSize?: number, cursor?: string) {
    const response = await request.get('/api/patients', {
      params: {
        ...(pageSize === undefined ? {} : { page_size: pageSize }),
        ...(cursor === undefined ? {} : { cursor }),
      },
    });
    expect(response.ok()).toBe(true);
    const page: PatientPage = await response.json();
    return page;
  }

  return {
    listPatients,
    async getPatient(id: string) {
      const response = await request.get(
        `/api/patients/${encodeURIComponent(id)}`,
      );
      return { status: response.status(), body: await response.json() };
    },
    async expectInvalidPaginationRejected() {
      expect((await request.get('/api/patients?cursor=invalid')).status()).toBe(
        422,
      );
      expect((await request.get('/api/patients?page_size=0')).status()).toBe(
        422,
      );
    },
    async expectRoutesUnderApi() {
      const response = await request.get('/api/openapi/openapi.json');
      expect(response.ok()).toBe(true);
      const { paths } = await response.json();
      const routes = Object.keys(paths);
      expect(routes).toContain('/api/patients');
      for (const route of routes) {
        expect(route).toMatch(/^\/api\//);
      }
    },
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
