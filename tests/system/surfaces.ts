import { expect, type APIRequestContext, type Page } from '@playwright/test';

type PatientWrite = {
  given_names?: string;
  family_name?: string;
  birth_date: string;
  last_visit?: string | null;
  status?: string;
  blood_type?: string | null;
  allergies?: string[];
  conditions?: string[];
  contact_info?: { email?: string | null; phone?: string | null } | null;
  address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    region?: string | null;
    postal_code?: string | null;
    country?: string | null;
  } | null;
};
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

  function patientNotesPath(id: string) {
    return `/api/patients/${encodeURIComponent(id)}/notes`;
  }

  return {
    listPatients,
    async createPatientNote(
      id: string,
      data: Partial<{ timestamp: string; content: string }>,
    ) {
      const response = await request.post(patientNotesPath(id), { data });
      return { status: response.status(), body: await response.json() };
    },
    async listPatientNotes(id: string) {
      const response = await request.get(patientNotesPath(id));
      return { status: response.status(), body: await response.json() };
    },
    async deletePatientNote(id: string, noteId: string) {
      const response = await request.delete(
        `${patientNotesPath(id)}/${encodeURIComponent(noteId)}`,
      );
      return { status: response.status(), body: await response.text() };
    },
    async searchPatients(data: {
      sort_by: 'name' | 'last_visit' | 'status';
      name?: string;
      descending?: boolean;
      page_size?: number;
      cursor?: unknown;
    }) {
      const response = await request.post('/api/patients/search', { data });
      expect(response.ok()).toBe(true);
      const result: { patients: PatientSummary[]; next_cursor: unknown } =
        await response.json();
      return result;
    },
    async getPatient(id: string) {
      const response = await request.get(
        `/api/patients/${encodeURIComponent(id)}`,
      );
      return { status: response.status(), body: await response.json() };
    },
    async waitForGeneration() {
      await expect
        .poll(async () =>
          (
            await request.get(`${process.env.OPENAI_BASE_URL}/pending`)
          ).status(),
        )
        .toBe(200);
    },
    async releaseGeneration() {
      await request.post(`${process.env.OPENAI_BASE_URL}/release`);
    },
    async getPatientSummary(id: string) {
      const response = await request.get(
        `/api/patients/${encodeURIComponent(id)}/summary`,
      );
      return { status: response.status(), body: await response.json() };
    },
    async createPatient(data: Partial<PatientWrite>) {
      const response = await request.post('/api/patients', { data });
      return {
        status: response.status(),
        body: await response.json(),
        location: response.headers().location,
      };
    },
    async updatePatient(id: string, data: Partial<PatientWrite>) {
      const response = await request.put(
        `/api/patients/${encodeURIComponent(id)}`,
        { data },
      );
      return { status: response.status(), body: await response.json() };
    },
    async deletePatient(id: string) {
      const response = await request.delete(
        `/api/patients/${encodeURIComponent(id)}`,
      );
      return { status: response.status(), body: await response.text() };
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
      expect(await response.json()).toEqual({
        status: 'ok',
        clinical_timezone: process.env.CLINICAL_TIMEZONE ?? 'America/New_York',
      });
    },
  };
}

export function browserSurface(page: Page) {
  const table = page.getByTestId('patient-list');
  const dialog = page.getByRole('dialog');
  const main = page.getByRole('main');
  const notes = main.getByTestId('patient-notes');
  const noteForm = notes.getByRole('form', { name: 'Add a note' });
  const pagination = page.getByRole('navigation', {
    name: 'Patient list pages',
  });
  const next = pagination.getByRole('button', { name: 'Next', exact: true });
  const filters = page.getByRole('search', { name: 'Filter patients' });

  return {
    async expectOnline() {
      await page.goto('/');
      await expect(page.getByRole('status')).toHaveText('API is online');
      await expect(
        page.getByText(/Unauthenticated demo.*Do not enter real patient data/),
      ).toContainText(
        `Clinical timezone: ${process.env.CLINICAL_TIMEZONE ?? 'America/New_York'}`,
      );
    },
    async expectDashboardNavigation() {
      const main = page.getByRole('main');
      const headerNavigation = page.getByRole('navigation', {
        name: 'Main navigation',
      });
      const dashboardLink = headerNavigation.getByRole('link', {
        name: 'Dashboard',
        exact: true,
      });
      const patientLink = headerNavigation.getByRole('link', {
        name: 'Patients',
        exact: true,
      });
      const dashboard = main.getByRole('heading', {
        name: 'Dashboard',
        exact: true,
      });

      await page.goto('/');
      await expect(dashboard).toBeVisible();
      await expect(dashboardLink).toHaveAttribute('aria-current', 'page');
      await expect(table).toHaveCount(0);
      await main.getByRole('link', { name: 'Patients', exact: true }).click();
      await expect(page).toHaveURL(/\/patients\/$/);
      await expect(table).toBeVisible();
      await expect(patientLink).toHaveAttribute('aria-current', 'page');

      await dashboardLink.click();
      await expect(dashboard).toBeVisible();
      await patientLink.click();
      await expect(page).toHaveURL(/\/patients\/$/);
      await expect(table).toBeVisible();
    },
    async openPatientList(width?: number) {
      if (width !== undefined) {
        await page.setViewportSize({ width, height: 850 });
      }
      await page.goto('/patients/');
      await expect(table).toBeVisible();
    },
    async expectClinicalSummary(
      id: string,
      chartValues: string[],
      note: string,
    ) {
      const summary = main.getByRole('region', { name: 'Clinical summary' });
      await page.route('**/api/patients/*/summary', (route) => route.abort(), {
        times: 1,
      });
      await page.goto(`/patients/${encodeURIComponent(id)}/`);
      await expect(summary.getByRole('alert')).toContainText(
        'Could not load the summary. Try again in a moment.',
      );
      const requestStarted = page.waitForRequest((request) =>
        request.url().endsWith('/summary'),
      );
      await summary.getByRole('button', { name: 'Retry' }).click();
      await requestStarted;
      await expect(summary.getByRole('status')).toHaveText('Loading summary…');
      await expect(
        summary.getByRole('heading', { name: 'Follow-up' }),
      ).toHaveCount(0);
      for (const value of chartValues) {
        await expect(summary.getByText(value, { exact: true })).toBeVisible();
      }
      await expect(
        summary.getByRole('heading', { name: 'AI-generated note narrative' }),
      ).toBeVisible();
      await expect(summary.getByText(note, { exact: false })).toBeVisible();
      await expect(
        summary.getByRole('heading', { name: 'Follow-up' }),
      ).toBeVisible();
      await expect(summary.getByRole('listitem')).toHaveText(
        'Recorded on 2024-09-11.',
      );
      await expect(
        summary.getByRole('button', { name: 'Untrusted HTML' }),
      ).toHaveCount(0);
      await expect(
        summary.getByRole('link', { name: 'Outside link' }),
      ).toHaveCount(0);
      await expect(summary.getByRole('img')).toHaveCount(0);
      await expect(summary.getByRole('status')).toHaveCount(0);
      const sections = await main
        .getByRole('heading', { level: 2 })
        .allTextContents();
      expect(sections.indexOf('Clinical summary')).toBeLessThan(
        sections.indexOf('Notes'),
      );
      await page.reload();
      await expect(summary.getByText(note, { exact: false })).toBeVisible();
    },
    async loseNoteResponse(method: 'POST' | 'DELETE') {
      await page.route(
        method === 'POST'
          ? '**/api/patients/*/notes'
          : '**/api/patients/*/notes/*',
        async (route) => {
          await route.fetch();
          await route.abort();
        },
        { times: 1 },
      );
    },
    async expectNarrative(value: string) {
      await expect(
        main.getByRole('region', { name: 'Clinical summary' }),
      ).toContainText(value);
    },
    async openPatientNotes(id: string) {
      await page.goto(`/patients/${encodeURIComponent(id)}/`);
      await expect(notes).toBeVisible();
    },
    async expectNoPatientNotes() {
      await expect(notes.getByText('No notes yet.')).toBeVisible();
    },
    async enterPatientNote(content: string, localDateTime: string) {
      await noteForm.getByLabel('Note text').fill(content);
      await noteForm.getByLabel('Date and time (local)').fill(localDateTime);
    },
    async submitPatientNote() {
      await noteForm.getByRole('button', { name: 'Add note' }).click();
    },
    async expectPatientNoteError(message: string) {
      await expect(noteForm.getByRole('alert')).toContainText(message);
    },
    async expectPatientNote(content: string, timestamp: string) {
      const entry = notes.getByRole('listitem').filter({ hasText: content });
      await expect(entry.getByText(content, { exact: true })).toBeVisible();
      const time = entry.locator('time');
      await expect(time).toBeVisible();
      await expect(time).toHaveAttribute('datetime', timestamp);
      await expect(time).toContainText('2024');
    },
    async choosePatientNoteDeletion(content: string, confirm: boolean) {
      const prompt = page.waitForEvent('dialog').then(async (dialog) => {
        const type = dialog.type();
        const message = dialog.message();
        if (confirm) await dialog.accept();
        else await dialog.dismiss();
        return { type, message };
      });
      await notes
        .getByRole('listitem')
        .filter({ hasText: content })
        .getByRole('button', { name: 'Delete note' })
        .click();
      expect(await prompt).toEqual({
        type: 'confirm',
        message: 'Delete this note? This cannot be undone.',
      });
    },
    async expectPatientListRetry(message: string) {
      await page.route('**/api/patients/search', (route) => route.abort(), {
        times: 1,
      });
      await page.goto('/patients/');
      await expect(page.getByRole('alert')).toHaveText(message);
      await pagination.getByRole('button', { name: 'Retry' }).click();
      await expect(table).toBeVisible();
    },
    async openPatientFromList(name: string) {
      await table.getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(/\/patients\/[^/]+\/$/);
    },
    async openPatientDetails(id: string) {
      await page.goto(`/patients/${id}/`);
    },
    async backToPatientList() {
      await main.getByRole('link', { name: 'Back to patients' }).click();
      await expect(table).toBeVisible();
    },
    async expectPatientDetails(name: string, details: string[] = []) {
      await expect(
        main.getByRole('heading', { name, exact: true }),
      ).toBeVisible();
      await expect(dialog).toHaveCount(0);
      const chart = main.getByRole('region', { name: 'Chart details' });
      for (const text of details) {
        await expect(chart.getByText(text, { exact: true })).toBeVisible();
      }
    },
    async expectPatientLoadError(message: string) {
      await expect(main.getByRole('alert')).toContainText(message);
    },
    async retryPatientDetails() {
      await main.getByRole('button', { name: 'Retry' }).click();
    },
    async openPatientForm(mode: 'Add patient' | 'Edit patient') {
      await main.getByRole('button', { name: mode, exact: true }).click();
      await expect(page.getByRole('dialog', { name: mode })).toBeVisible();
    },
    async fillPatientForm(fields: Record<string, string>) {
      for (const [label, value] of Object.entries(fields)) {
        const field = dialog.getByLabel(label, { exact: true });
        if (label === 'Blood type') {
          await field.selectOption(value);
        } else {
          await field.fill(value);
        }
      }
    },
    async expectBloodTypeOptions() {
      const options = dialog
        .getByRole('combobox', { name: 'Blood type' })
        .getByRole('option');
      await expect(options).toHaveText([
        'Not recorded',
        'A+',
        'A-',
        'B+',
        'B-',
        'AB+',
        'AB-',
        'O+',
        'O-',
      ]);
    },
    async expectPatientFormValue(label: string, value: string) {
      await expect(dialog.getByLabel(label, { exact: true })).toHaveValue(
        value,
      );
    },
    async expectPatientValidationError(label: string, message: string) {
      const input = dialog.getByLabel(label, { exact: true });
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(input).toHaveAccessibleDescription(message);
    },
    async submitPatientForm(action: 'Add patient' | 'Save changes') {
      await dialog.getByRole('button', { name: action, exact: true }).click();
    },
    async expectPatientSaveError(message: string) {
      await expect(dialog.getByRole('alert')).toContainText(message);
    },
    async createPatientWithForm() {
      const saved = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/patients' &&
          response.request().method() === 'POST' &&
          response.status() === 201,
      );
      await dialog
        .getByRole('button', { name: 'Add patient', exact: true })
        .click();
      const location = (await saved).headers().location;
      const id = /^\/api\/patients\/([^/]+)$/.exec(location ?? '')?.[1];
      if (!id) {
        throw new Error(
          'The patient creation response is missing its Location header.',
        );
      }
      return id;
    },
    async failNextPatientRequest(method: 'POST' | 'PUT' | 'GET', id?: string) {
      const path = id ? `/api/patients/${id}` : '/api/patients';
      await page.route(
        (url) => url.pathname === path,
        async (route) => {
          if (route.request().method() === method) {
            await route.abort('failed');
          } else {
            await route.fallback();
          }
        },
        { times: 1 },
      );
    },
    async expectPatientLayout(stacked: boolean) {
      const header = page.getByRole('banner');
      const sidebar = page.getByRole('complementary', {
        name: 'Patient workspace',
      });
      const main = page.getByRole('main');
      await expect(
        header
          .getByRole('navigation', { name: 'Main navigation' })
          .getByRole('link', { name: 'Patients' }),
      ).toBeVisible();
      await expect(
        sidebar
          .getByRole('navigation', { name: 'Workspace navigation' })
          .getByRole('link', { name: 'Patient list' }),
      ).toBeVisible();
      await expect(
        main.getByRole('heading', { name: 'Patients', exact: true }),
      ).toBeVisible();
      const sidebarBox = await sidebar.boundingBox();
      const mainBox = await main.boundingBox();
      if (!sidebarBox || !mainBox) {
        throw new Error(
          'Expected the patient sidebar and main content to be visible.',
        );
      }
      if (stacked) {
        expect(sidebarBox.y + sidebarBox.height).toBeLessThanOrEqual(
          mainBox.y + 1,
        );
      } else {
        expect(sidebarBox.x + sidebarBox.width).toBeLessThanOrEqual(
          mainBox.x + 1,
        );
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    },
    async expectPatientPage(names: string[]) {
      for (const name of ['Name', 'Last visit', 'Status']) {
        await expect(
          table.getByRole('columnheader', { name, exact: true }),
        ).toBeVisible();
      }
      await expect(table.getByRole('rowheader')).toHaveText(names);
    },
    async sortPatients(name: string, order: 'ascending' | 'descending') {
      const column = table.getByRole('columnheader', { name, exact: true });
      await column.getByRole('button', { name, exact: true }).click();
      await expect(column).toHaveAttribute('aria-sort', order);
    },
    async filterPatients({ name = '', status = '', visit = 'any' } = {}) {
      await filters.getByLabel('Patient name').fill(name);
      await filters.getByLabel('Status').fill(status);
      await filters.getByLabel('Last visit').selectOption(visit);
      await filters.getByRole('button', { name: 'Search' }).click();
    },
    async clearPatientFilters() {
      await filters.getByRole('button', { name: 'Clear' }).click();
    },
    async expectNoMatchingPatients() {
      await expect(
        page.getByText('No patients match these filters.'),
      ).toBeVisible();
    },
    async nextPatientPage() {
      await next.click();
    },
    async previousPatientPage() {
      await pagination.getByRole('button', { name: 'Previous' }).click();
    },
    async firstPatientPage() {
      await pagination.getByRole('button', { name: 'First' }).click();
    },
    async setPatientsPerPage(size: number) {
      await pagination.getByLabel('Rows per page').selectOption(String(size));
    },
    async expectPatientPagePosition(
      pageNumber: number,
      first: number,
      last: number,
    ) {
      await expect(
        pagination.getByText(`Page ${pageNumber}`, { exact: true }),
      ).toBeVisible();
      await expect(
        pagination.getByText(`Rows ${first}–${last}`, { exact: true }),
      ).toBeVisible();
    },
    async expectLastPatientPage() {
      await expect(next).toBeDisabled();
    },
    async expectPatientListEntry(
      name: string,
      lastVisit: string,
      status: string,
    ) {
      const row = table.getByRole('row').filter({
        has: page.getByRole('rowheader', { name, exact: true }),
      });
      while ((await row.count()) === 0 && (await next.isEnabled())) {
        await next.click();
        await expect(table).toBeVisible();
      }
      await expect(row.getByRole('cell')).toHaveText([lastVisit, status]);
    },
  };
}
