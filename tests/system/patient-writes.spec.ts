import { expect, test } from '@playwright/test';
import { apiSurface, browserSurface, patientDisplayName } from './surfaces';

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

test('creates and edits a patient in the shared form with validation and retry', async ({
  request,
  page,
}) => {
  const api = apiSurface(request);
  const browser = browserSurface(page);
  const name = 'Jamie Form Example';
  await browser.openPatientList(375);
  await browser.openPatientForm('Add patient');
  await browser.expectBloodTypeOptions();
  await browser.submitPatientForm('Add patient');
  await browser.expectPatientValidationError(
    'Given names',
    'Enter given names or a family name.',
  );
  await browser.expectPatientValidationError(
    'Birth date',
    'Enter a valid date of birth.',
  );

  await browser.fillPatientForm({
    'Given names': 'Jamie Form',
    'Family name': 'Example',
    'Birth date': '2999-01-01',
    'Last visit': '2999-02-01',
  });
  await browser.submitPatientForm('Add patient');
  await browser.expectPatientValidationError(
    'Birth date',
    'Date of birth cannot be in the future.',
  );
  await browser.expectPatientValidationError(
    'Last visit',
    'Last visit cannot be in the future.',
  );

  await browser.fillPatientForm({
    'Birth date': '1990-04-10',
    'Last visit': '1989-04-10',
    Email: 'invalid',
  });
  await browser.submitPatientForm('Add patient');
  await browser.expectPatientValidationError(
    'Last visit',
    'Last visit cannot be before the patient’s birth date.',
  );
  await browser.expectPatientValidationError(
    'Email',
    'Enter an email address like name@example.com.',
  );

  await browser.fillPatientForm({
    'Last visit': '2024-03-12',
    Status: 'Follow-up',
    'Blood type': 'B+',
    Allergies: 'Latex\nPollen',
    Conditions: 'Asthma',
    Email: 'jamie@example.com',
    Phone: '555-0103',
    'Address line 1': '12 Example Road',
    City: 'Example City',
    'Postal code': '60000',
  });
  await browser.failNextPatientRequest('POST');
  await browser.submitPatientForm('Add patient');
  await browser.expectPatientSaveError(
    'Could not confirm that the patient was added.',
  );
  await browser.expectPatientFormValue('Email', 'jamie@example.com');

  const id = await browser.createPatientWithForm();
  try {
    await browser.expectPatientDetails(name, [
      'Follow-up',
      'Latex, Pollen',
      'jamie@example.com',
      '12 Example Road',
    ]);
    const created = await api.getPatient(id);
    expect(created.body).toMatchObject({
      given_names: 'Jamie Form',
      family_name: 'Example',
      blood_type: 'B+',
      conditions: ['Asthma'],
      contact_info: { email: 'jamie@example.com', phone: '555-0103' },
      address: { city: 'Example City', postal_code: '60000' },
    });

    await browser.backToPatientList();
    await browser.filterPatients({ name });
    await browser.openPatientFromList(name);
    await browser.expectPatientDetails(name);
    await browser.openPatientForm('Edit patient');
    await browser.expectPatientFormValue('Given names', 'Jamie Form');
    await browser.expectPatientFormValue('Family name', 'Example');
    await browser.expectPatientFormValue('Blood type', 'B+');
    await browser.expectPatientFormValue('Birth date', '1990-04-10');
    await browser.expectPatientFormValue('Allergies', 'Latex\nPollen');
    await browser.fillPatientForm({
      'Given names': 'Jamie Updated',
      'Blood type': 'O-',
      Status: '',
      Allergies: '',
    });
    await browser.failNextPatientRequest('PUT', id);
    await browser.submitPatientForm('Save changes');
    await browser.expectPatientSaveError('Could not reach the server.');
    await browser.expectPatientFormValue('Given names', 'Jamie Updated');
    expect(patientDisplayName((await api.getPatient(id)).body)).toBe(name);

    await browser.submitPatientForm('Save changes');
    await browser.expectPatientDetails('Jamie Updated Example', [
      'Not set',
      'None listed',
      'jamie@example.com',
    ]);
    expect((await api.getPatient(id)).body).toMatchObject({
      given_names: 'Jamie Updated',
      family_name: 'Example',
      blood_type: 'O-',
      status: '',
      allergies: [],
      conditions: ['Asthma'],
    });
  } finally {
    await api.deletePatient(id);
  }
});

function ageInYears(birthDate: string) {
  const [year, month, day] = new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.CLINICAL_TIMEZONE ?? 'America/New_York',
  })
    .format(new Date())
    .split('-');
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

    const order = {
      sort_by: 'last_visit',
      descending: true,
      page_size: 1,
    } as const;
    const visited = await api.searchPatients(order);
    expect(visited.patients.map((patient) => patient.id)).toEqual([id]);
    expect(visited.next_cursor).not.toBeNull();
    const unvisited = await api.searchPatients({
      ...order,
      cursor: visited.next_cursor,
    });
    expect(unvisited.patients).toHaveLength(1);
    expect(unvisited.patients[0].last_visit).toBeNull();

    const updated = await api.updatePatient(id, replacement);
    expect(updated).toEqual({
      status: 200,
      body: {
        id,
        age: ageInYears(replacement.birth_date),
        ...replacement,
      },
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

test('sorts names by family name then given names across cursor pages', async ({
  request,
}) => {
  const api = apiSurface(request);
  const names = [
    { given_names: 'Zoe', family_name: 'A NameSortTest' },
    { given_names: '  Ada  ', family_name: ' A NameSortTest ' },
    { given_names: 'Aaron', family_name: 'Z NameSortTest' },
    { family_name: 'M NameSortTest' },
    { given_names: 'MononymNameSortTest' },
  ];
  const ids: string[] = [];
  try {
    for (const name of names) {
      const created = await api.createPatient({
        ...name,
        birth_date: '1990-01-01',
      });
      expect(created.status).toBe(201);
      ids.push(created.body.id);
    }
    expect((await api.getPatient(ids[1])).body).toMatchObject({
      given_names: 'Ada',
      family_name: 'A NameSortTest',
    });
    const ascending = [
      'MononymNameSortTest',
      'Ada A NameSortTest',
      'Zoe A NameSortTest',
      'M NameSortTest',
      'Aaron Z NameSortTest',
    ];
    for (const descending of [false, true]) {
      const expected = descending ? [...ascending].reverse() : ascending;
      let cursor: unknown;
      for (const [index, name] of expected.entries()) {
        const page = await api.searchPatients({
          name: 'NameSortTest',
          sort_by: 'name',
          descending,
          page_size: 1,
          cursor,
        });
        expect(page.patients.map(patientDisplayName)).toEqual([name]);
        if (index < expected.length - 1) {
          expect(page.next_cursor).not.toBeNull();
        } else {
          expect(page.next_cursor).toBeNull();
        }
        cursor = page.next_cursor;
      }
    }
  } finally {
    for (const id of ids) await api.deletePatient(id);
  }
});

test('validates patient dates on create and update', async ({ request }) => {
  const api = apiSurface(request);
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: process.env.CLINICAL_TIMEZONE ?? 'America/New_York',
  }).format(new Date());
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

test('creates, lists, and deletes notes scoped to a patient', async ({
  request,
}) => {
  const api = apiSurface(request);
  const absentId = '00000000-0000-0000-0000-000000000000';
  const older = {
    content: 'Follow-up scheduled.\nBring current medication list.',
    timestamp: '2024-08-17T10:30:00Z',
  };
  const newer = {
    content: '  Follow-up confirmed.  ',
    timestamp: '2024-08-17T07:45:00-04:00',
  };
  const patients: string[] = [];

  try {
    for (const given_names of ['Notes Owner', 'Another Patient']) {
      const created = await api.createPatient({
        given_names,
        family_name: 'Example',
        birth_date: '1990-01-01',
      });
      expect(created.status).toBe(201);
      patients.push(created.body.id);
    }
    const [id, otherId] = patients;
    expect(await api.listPatientNotes(id)).toEqual({
      status: 200,
      body: { notes: [] },
    });
    expect((await api.listPatientNotes(absentId)).status).toBe(404);
    expect((await api.createPatientNote(absentId, older)).status).toBe(404);
    for (const invalid of [
      { content: older.content },
      { timestamp: older.timestamp },
      { ...older, timestamp: '2024-08-17T10:30:00' },
      { ...older, content: ' \n ' },
    ]) {
      expect((await api.createPatientNote(id, invalid)).status).toBe(422);
    }

    const recent = await api.createPatientNote(id, newer);
    const previous = await api.createPatientNote(id, older);
    expect(recent.status).toBe(201);
    expect(previous.status).toBe(201);
    expect(recent.body).toEqual({
      id: expect.any(String),
      content: newer.content,
      timestamp: '2024-08-17T11:45:00Z',
    });
    expect(previous.body).toEqual({ id: expect.any(String), ...older });
    expect(recent.body.id).not.toBe(previous.body.id);
    expect(await api.listPatientNotes(id)).toEqual({
      status: 200,
      body: { notes: [recent.body, previous.body] },
    });

    expect(await api.listPatientNotes(otherId)).toEqual({
      status: 200,
      body: { notes: [] },
    });
    expect((await api.deletePatientNote(otherId, recent.body.id)).status).toBe(
      404,
    );
    expect(await api.deletePatientNote(id, recent.body.id)).toEqual({
      status: 204,
      body: '',
    });
    expect((await api.deletePatientNote(id, recent.body.id)).status).toBe(404);
    expect(await api.listPatientNotes(id)).toEqual({
      status: 200,
      body: { notes: [previous.body] },
    });
    expect((await api.deletePatient(id)).status).toBe(204);
    expect((await api.listPatientNotes(id)).status).toBe(404);
    expect((await api.deletePatientNote(id, previous.body.id)).status).toBe(
      404,
    );
  } finally {
    for (const id of patients) await api.deletePatient(id);
  }
});

test('summarizes patient notes and regenerates only when the notes change', async ({
  request,
}) => {
  const api = apiSurface(request);
  const absentId = '00000000-0000-0000-0000-000000000000';
  const created = await api.createPatient(initial);
  expect(created.status).toBe(201);
  const { id } = created.body;
  const timestamp = '2024-09-10T09:00:00Z';
  const chart = {
    given_names: initial.given_names,
    family_name: initial.family_name,
    age: ageInYears(initial.birth_date),
    blood_type: initial.blood_type,
    conditions: initial.conditions,
    allergies: initial.allergies,
  };

  try {
    expect((await api.getPatientSummary(absentId)).status).toBe(404);
    expect(await api.getPatientSummary(id)).toEqual({
      status: 200,
      body: { ...chart, narrative: null },
    });
    expect(
      (
        await api.createPatientNote(id, {
          timestamp,
          content: 'Follow-up scheduled.',
        })
      ).status,
    ).toBe(201);
    const [first, concurrent] = await Promise.all([
      api.getPatientSummary(id),
      api.getPatientSummary(id),
    ]);
    expect(first).toEqual({
      status: 200,
      body: {
        ...chart,
        narrative: expect.stringContaining('Follow-up scheduled.'),
      },
    });
    expect(concurrent).toEqual(first);
    expect(await api.getPatientSummary(id)).toEqual(first);

    const updated = await api.updatePatient(id, {
      ...initial,
      blood_type: 'O-',
    });
    expect(updated.status).toBe(200);
    expect(await api.getPatientSummary(id)).toEqual({
      status: 200,
      body: { ...first.body, blood_type: 'O-' },
    });

    const secondNote = await api.createPatientNote(id, {
      timestamp: '2024-09-11T09:00:00Z',
      content: 'Follow-up completed.',
    });
    expect(secondNote.status).toBe(201);
    const expanded = await api.getPatientSummary(id);
    expect(expanded.status).toBe(200);
    expect(expanded.body.narrative).toContain(
      'Follow-up scheduled. Follow-up completed.',
    );
    expect((await api.deletePatientNote(id, secondNote.body.id)).status).toBe(
      204,
    );
    const reduced = await api.getPatientSummary(id);
    expect(reduced.status).toBe(200);
    expect(reduced.body.narrative).toContain('Follow-up scheduled.');
    expect(reduced.body.narrative).not.toContain('Follow-up completed.');

    const failing = await api.createPatientNote(id, {
      timestamp,
      content: 'Simulate provider failure',
    });
    expect(failing.status).toBe(201);
    expect((await api.getPatientSummary(id)).status).toBe(502);
    expect((await api.deletePatientNote(id, failing.body.id)).status).toBe(204);
    const interrupted = await api.createPatientNote(id, {
      timestamp,
      content: 'Incomplete provider response',
    });
    expect(interrupted.status).toBe(201);
    expect((await api.getPatientSummary(id)).status).toBe(502);
    expect((await api.getPatientSummary(id)).status).toBe(502);
    expect((await api.deletePatientNote(id, interrupted.body.id)).status).toBe(
      204,
    );
    expect((await api.getPatientSummary(id)).status).toBe(200);
  } finally {
    await api.deletePatient(id);
  }
});

test('displays the chart and AI-generated narrative in the clinical summary', async ({
  page,
  request,
}) => {
  const api = apiSurface(request);
  const browser = browserSurface(page);
  const patient = { ...initial, given_names: 'Summary Example' };
  const created = await api.createPatient(patient);
  expect(created.status).toBe(201);
  const { id } = created.body;
  const content = 'Discussed the results at the follow-up visit.';
  try {
    expect(
      (
        await api.createPatientNote(id, {
          content,
          timestamp: '2024-09-12T01:00:00Z',
        })
      ).status,
    ).toBe(201);
    await browser.expectClinicalSummary(
      id,
      [
        patientDisplayName(patient),
        `${ageInYears(patient.birth_date)} years`,
        patient.blood_type,
        patient.conditions.join(', '),
        patient.allergies.join(', '),
      ],
      content,
    );
  } finally {
    await api.deletePatient(id);
  }
});

for (const lost of [false, true]) {
  test(
    lost
      ? 'reconciles notes and summary after lost write responses'
      : 'shows dated notes and adds or deletes them from the patient page',
    async ({ request, page }) => {
      const api = apiSurface(request);
      const browser = browserSurface(page);
      const patient = await api.createPatient({
        given_names: 'Notes Form',
        family_name: 'Example',
        birth_date: '1990-01-01',
      });
      expect(patient.status).toBe(201);
      const { id } = patient.body;
      const content = 'Discussed the follow-up plan.';
      try {
        await browser.openPatientNotes(id);
        await browser.expectNoPatientNotes();
        await browser.enterPatientNote('   ', '2024-08-17T10:30');
        await browser.submitPatientNote();
        await browser.expectPatientNoteError('Enter some text for the note.');

        if (lost) await browser.loseNoteResponse('POST');
        await browser.enterPatientNote(content, '2024-08-17T10:30');
        await browser.submitPatientNote();
        await expect
          .poll(async () => (await api.listPatientNotes(id)).body.notes)
          .toEqual([
            { id: expect.any(String), timestamp: expect.any(String), content },
          ]);
        const { notes } = (await api.listPatientNotes(id)).body;
        await browser.expectPatientNote(content, notes[0].timestamp);

        await browser.expectNarrative(content);
        await browser.openPatientNotes(id);
        await browser.expectPatientNote(content, notes[0].timestamp);
        await browser.choosePatientNoteDeletion(content, false);
        await browser.expectPatientNote(content, notes[0].timestamp);
        await browser.expectNarrative(content);
        if (lost) await browser.loseNoteResponse('DELETE');
        await browser.choosePatientNoteDeletion(content, true);
        await browser.expectNarrative('There are no notes to summarize yet.');
        await browser.expectNoPatientNotes();
        expect((await api.listPatientNotes(id)).body).toEqual({ notes: [] });
      } finally {
        await api.deletePatient(id);
      }
    },
  );
}
test('editing a name preserves multiline clinical entries', async ({
  request,
  page,
}) => {
  const api = apiSurface(request),
    browser = browserSurface(page);
  const entries = ['Penicillin\nSevere reaction', ' Latex '];
  const {
    body: { id },
  } = await api.createPatient({
    ...initial,
    status: '  Chart received  ',
    allergies: entries,
    conditions: entries,
  });
  try {
    await browser.openPatientDetails(id);
    await browser.openPatientForm('Edit patient');
    await browser.fillPatientForm({ 'Given names': 'Alex' });
    await browser.submitPatientForm('Save changes');
    await browser.expectPatientDetails('Alex Example');
    expect((await api.getPatient(id)).body).toMatchObject({
      status: '  Chart received  ',
      allergies: entries,
      conditions: entries,
    });
  } finally {
    await api.deletePatient(id);
  }
});

test('a note deleted during generation cannot appear in the returned or cached summary', async ({
  request,
}) => {
  const api = apiSurface(request);
  const {
    body: { id },
  } = await api.createPatient(initial);
  try {
    const note = await api.createPatientNote(id, {
      timestamp: '2024-09-11T01:00:00Z',
      content: 'Hold generation for deletion',
    });
    const pending = api.getPatientSummary(id);
    await api.waitForGeneration();
    try {
      expect((await api.deletePatientNote(id, note.body.id)).status).toBe(204);
    } finally {
      await api.releaseGeneration();
    }
    expect((await pending).body.narrative).toBeNull();
    expect((await api.getPatientSummary(id)).body.narrative).toBeNull();
  } finally {
    await api.deletePatient(id);
  }
});
