import { expect, test } from '@playwright/test';
import { apiSurface, browserSurface, patientDisplayName } from './surfaces';

test('opens a patient from the list and retries a failed detail request', async ({
  page,
  request,
}) => {
  const browser = browserSurface(page);
  const {
    patients: [patient],
  } = await apiSurface(request).listPatients(1);
  await browser.openPatientList();
  await browser.failNextPatientRequest('GET', patient.id);
  await browser.openPatientFromList(patientDisplayName(patient));
  await browser.expectPatientLoadError('Could not reach the server.');
  await browser.retryPatientDetails();
  await browser.expectPatientDetails(patientDisplayName(patient));
});

test('shows an actionable message for a missing patient', async ({ page }) => {
  const browser = browserSurface(page);
  await browser.openPatientDetails('00000000-0000-0000-0000-000000000000');
  await browser.expectPatientLoadError('This patient could not be found.');
  await browser.backToPatientList();
});

test('gets details for a patient from the list', async ({ request }) => {
  const api = apiSurface(request);
  const {
    patients: [patient],
  } = await api.listPatients(1);
  expect(patient).toBeDefined();
  const detail = await api.getPatient(patient.id);
  expect(detail).toEqual({
    status: 200,
    body: {
      ...patient,
      blood_type: null,
      allergies: [],
      conditions: [],
      contact_info: null,
      address: null,
    },
  });
  expect(patient.last_visit).toBeNull();
  expect(patient.status).toBe('');
});

test('returns 404 for an unknown patient UUID', async ({ request }) => {
  const id = '00000000-0000-0000-0000-000000000000';
  const { status, body } = await apiSurface(request).getPatient(id);
  expect(status).toBe(404);
  expect(body.message).toContain(id);
  expect(body.message).toContain('GET /api/patients');
});

test('returns 422 for a malformed patient UUID', async ({ request }) => {
  const { status } = await apiSurface(request).getPatient('not-a-uuid');
  expect(status).toBe(422);
});
