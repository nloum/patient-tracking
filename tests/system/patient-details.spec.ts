import { expect, test } from '@playwright/test';
import { apiSurface } from './surfaces';

test('gets details for a patient from the list', async ({ request }) => {
  const api = apiSurface(request);
  const {
    patients: [patient],
  } = await api.listPatients(1);
  expect(patient).toBeDefined();
  expect(await api.getPatient(patient.id)).toEqual({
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
