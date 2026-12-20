import { test } from '@playwright/test';
import { apiSurface, browserSurface, patientDisplayName } from './surfaces';

test('offers a retry when the patient list cannot load', async ({ page }) => {
  await browserSurface(page).expectPatientListRetry(
    'Could not load patients. Try again in a moment.',
  );
});

test('changes rows per page and returns directly to the first page', async ({
  page,
  request,
}) => {
  const browser = browserSurface(page);
  const { patients } = await apiSurface(request).listPatients(100);
  const names = patients.map(patientDisplayName);
  await browser.openPatientList(375);

  await browser.nextPatientPage();
  await browser.expectPatientPagePosition(2, 26, 50);
  await browser.setPatientsPerPage(10);
  await browser.expectPatientPage(names.slice(0, 10));
  await browser.expectPatientPagePosition(1, 1, 10);

  await browser.nextPatientPage();
  await browser.expectPatientPage(names.slice(10, 20));
  await browser.expectPatientPagePosition(2, 11, 20);
  await browser.firstPatientPage();
  await browser.expectPatientPage(names.slice(0, 10));

  await browser.setPatientsPerPage(100);
  await browser.expectPatientPage(names);
  await browser.expectPatientPagePosition(1, 1, 100);
  await browser.expectLastPatientPage();
});

test('sorts the complete list in either direction across page boundaries', async ({
  page,
  request,
}) => {
  const browser = browserSurface(page);
  const api = apiSurface(request);
  const { patients } = await api.listPatients(100);
  const { patients: ascending } = await api.searchPatients({
    sort_by: 'name',
    page_size: 100,
  });
  const { patients: descending } = await api.searchPatients({
    sort_by: 'name',
    descending: true,
    page_size: 100,
  });

  await browser.openPatientList();
  await browser.sortPatients('Name', 'ascending');
  await browser.expectPatientPage(
    ascending.slice(0, 25).map(patientDisplayName),
  );
  await browser.nextPatientPage();
  await browser.expectPatientPage(
    ascending.slice(25, 50).map(patientDisplayName),
  );
  await browser.sortPatients('Name', 'descending');
  await browser.expectPatientPage(
    descending.slice(0, 25).map(patientDisplayName),
  );
  await browser.sortPatients('Status', 'ascending');
  await browser.expectPatientPage(
    patients.slice(0, 25).map(patientDisplayName),
  );
  await browser.nextPatientPage();
  await browser.expectPatientPage(
    patients.slice(25, 50).map(patientDisplayName),
  );
});

test('searches all patients by name and filters by visit presence', async ({
  page,
  request,
}) => {
  const api = apiSurface(request);
  const browser = browserSurface(page);
  const { patients } = await api.listPatients(100);
  const name = patientDisplayName(patients[55]);
  const firstPageNames = patients.slice(0, 25).map(patientDisplayName);

  await browser.openPatientList();
  await browser.nextPatientPage();
  await browser.filterPatients({
    name: name.toUpperCase(),
    visit: 'unrecorded',
  });
  await browser.expectPatientPage([name]);
  await browser.filterPatients({ name, visit: 'recorded' });
  await browser.expectNoMatchingPatients();
  await browser.clearPatientFilters();
  await browser.expectPatientPage(firstPageNames);
});

for (const { width, stacked } of [
  { width: 1280, stacked: false },
  { width: 375, stacked: true },
]) {
  test(`shows the patient list and paginates at ${width}px`, async ({
    request,
    page,
  }) => {
    const api = apiSurface(request);
    const browser = browserSurface(page);
    const first = await api.listPatients(25);
    const second = await api.listPatients(25, first.next_cursor ?? undefined);
    const names = first.patients.map(patientDisplayName);

    await browser.openPatientList(width);
    await browser.expectPatientLayout(stacked);
    await browser.expectPatientPage(names);
    await browser.expectPatientListEntry(names[0], 'Not recorded', 'Not set');
    await browser.nextPatientPage();
    await browser.expectPatientPage(second.patients.map(patientDisplayName));
    await browser.previousPatientPage();
    await browser.expectPatientPage(names);
  });
}
