import { expect, test } from '@playwright/test';
import { apiSurface, patientDisplayName } from './surfaces';

for (const pageSize of [undefined, 23]) {
  const size = pageSize ?? 25;
  test(`lists patients in UUID order with exact cursor boundaries at page size ${size}`, async ({
    request,
  }) => {
    const api = apiSurface(request);
    const { patients, next_cursor } = await api.listPatients(100);
    expect(patients).toHaveLength(100);
    expect(next_cursor).toBeNull();
    const ids = patients.map(({ id }) => id);
    expect(ids).toEqual([...new Set(ids)].sort());

    for (const patient of patients) {
      expect(patient.id).toMatch(
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
      );
      expect(patientDisplayName(patient).trim()).toBeTruthy();
      expect(Object.keys(patient).sort()).toEqual([
        'age',
        'birth_date',
        'family_name',
        'given_names',
        'id',
        'last_visit',
        'status',
      ]);
      expect(patient.birth_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    let cursor: string | undefined;
    for (let offset = 0; offset < patients.length; offset += size) {
      const page = await api.listPatients(pageSize, cursor);
      const end = offset + size;
      expect(page.patients).toEqual(patients.slice(offset, end));
      expect(page.next_cursor).toBe(
        end < patients.length ? ids[end - 1] : null,
      );
      cursor = page.next_cursor ?? undefined;
    }

    expect(await api.listPatients(pageSize, ids[ids.length - 1])).toEqual({
      patients: [],
      next_cursor: null,
    });
  });
}

test('rejects invalid pagination', async ({ request }) => {
  await apiSurface(request).expectInvalidPaginationRejected();
});

test('publishes patient API routes under the API prefix', async ({
  request,
}) => {
  await apiSurface(request).expectRoutesUnderApi();
});
