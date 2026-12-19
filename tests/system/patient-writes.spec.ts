import { expect, test } from '@playwright/test';
import { apiSurface, browserSurface } from './surfaces';

const initial = {
  given_names: 'Avery',
  family_name: 'Example',
  birth_date: '1990-05-18',
  last_visit: '2024-08-17',
  status: 'Awaiting follow-up',
  blood_type: 'A+',
  allergies: ['Latex'],
  conditions: ['Asthma'],
  contact_info: { email: 'avery@example.com', phone: '555-0101' },
  address: {
    line1: '100 Example Street',
    line2: null,
    city: 'Example City',
    region: 'IL',
    postal_code: '60000',
    country: 'US',
  },
};
const replacement = {
  ...initial,
  given_names: 'Jordan',
  birth_date: '1989-12-31',
  last_visit: null,
  status: 'Charts received',
  blood_type: 'O-',
  allergies: [],
  conditions: ['Seasonal rhinitis'],
  contact_info: { email: null, phone: '555-0102' },
  address: null,
};

function ageInYears(birthDate: string) {
  const [year, month, day] = new Date().toISOString().slice(0, 10).split('-');
  const birthYear = Number(birthDate.slice(0, 4));
  return (
    Number(year) - birthYear - Number(`${month}-${day}` < birthDate.slice(5))
  );
}

test('creates, replaces, and deletes a patient', async ({ request, page }) => {
  const api = apiSurface(request);
  const created = await api.createPatient(initial);
  expect(created.status).toBe(201);
  const { id } = created.body;
  expect(id).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  try {
    expect(created.body).toEqual({
      id,
      age: ageInYears(initial.birth_date),
      ...initial,
    });
    expect(created.location).toBe(`/api/patients/${id}`);
    expect(await api.getPatient(id)).toEqual({
      status: 200,
      body: created.body,
    });

    const browser = browserSurface(page);
    await browser.openPatientList();
    await browser.filterPatients({
      status: initial.status.toUpperCase(),
      visit: 'recorded',
    });
    await browser.expectPatientPage(['Avery Example']);
    await browser.expectPatientListEntry(
      'Avery Example',
      'Aug 17, 2024',
      initial.status,
    );

    const updated = await api.updatePatient(id, replacement);
    expect(updated).toEqual({
      status: 200,
      body: { id, age: ageInYears(replacement.birth_date), ...replacement },
    });
    expect(await api.getPatient(id)).toEqual(updated);

    const firstPage = await api.listPatients(100);
    const listed = firstPage.next_cursor
      ? firstPage.patients.concat(
          (await api.listPatients(100, firstPage.next_cursor)).patients,
        )
      : firstPage.patients;
    expect(listed.filter((patient) => patient.id === id)).toEqual([
      {
        id,
        given_names: replacement.given_names,
        family_name: replacement.family_name,
        birth_date: replacement.birth_date,
        age: ageInYears(replacement.birth_date),
        last_visit: replacement.last_visit,
        status: replacement.status,
      },
    ]);

    expect(await api.deletePatient(id)).toEqual({ status: 204, body: '' });
    expect((await api.getPatient(id)).status).toBe(404);
    expect((await api.updatePatient(id, replacement)).status).toBe(404);
    expect((await api.deletePatient(id)).status).toBe(404);

    const remaining = await api.listPatients(100);
    expect(remaining.next_cursor).toBeNull();
    expect(remaining.patients.some((patient) => patient.id === id)).toBe(false);
  } finally {
    await api.deletePatient(id);
  }
});

test('rejects invalid patient writes', async ({ request }) => {
  const api = apiSurface(request);
  const id = '00000000-0000-0000-0000-000000000000';
  for (const invalid of [
    { given_names: '   ', family_name: ' ', birth_date: initial.birth_date },
    { birth_date: initial.birth_date },
    { given_names: initial.given_names, birth_date: 'not-a-date' },
    { given_names: initial.given_names },
    { ...initial, blood_type: 'invalid' },
  ]) {
    expect((await api.createPatient(invalid)).status).toBe(422);
    expect((await api.updatePatient(id, invalid)).status).toBe(422);
  }
  expect((await api.updatePatient('not-a-uuid', replacement)).status).toBe(422);
  expect((await api.deletePatient('not-a-uuid')).status).toBe(422);
});

test('validates patient dates on create and update', async ({ request }) => {
  const api = apiSurface(request);
  const today = new Date().toISOString().slice(0, 10);
  const patient = {
    given_names: 'Date Validation',
    family_name: 'Example',
    birth_date: '1990-01-02',
    last_visit: today,
  };
  const created = await api.createPatient(patient);
  expect(created.status).toBe(201);
  const id = created.body.id;
  try {
    for (const [field, value, message] of [
      ['birth_date', '2999-01-01', 'Date of birth cannot be in the future.'],
      ['last_visit', '2999-01-01', 'Last visit cannot be in the future.'],
      [
        'last_visit',
        '1990-01-01',
        'Last visit cannot be before the patient’s birth date.',
      ],
    ]) {
      const invalid = { ...patient, [field]: value };
      for (const response of [
        await api.createPatient(invalid),
        await api.updatePatient(id, invalid),
      ]) {
        expect(response.status).toBe(422);
        expect(response.body).toMatchObject([{ loc: [field], msg: message }]);
      }
    }
    expect(await api.getPatient(id)).toMatchObject({
      status: 200,
      body: patient,
    });
    const sameDay = { ...patient, birth_date: today, last_visit: today };
    expect(await api.updatePatient(id, sameDay)).toMatchObject({
      status: 200,
      body: sameDay,
    });
    const noVisit = { ...sameDay, last_visit: null };
    expect(await api.updatePatient(id, noVisit)).toMatchObject({
      status: 200,
      body: noVisit,
    });
  } finally {
    await api.deletePatient(id);
  }
});
