import { test } from '@playwright/test';
import { apiSurface, browserSurface, patientDisplayName } from './surfaces';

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
