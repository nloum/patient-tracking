import { test } from '@playwright/test';
import { apiSurface, browserSurface, patientDisplayName } from './surfaces';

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
