import type { PatientSummary } from './api/generated';

export function formatPatientName(
  patient: Pick<PatientSummary, 'given_names' | 'family_name'>,
) {
  return [patient.given_names, patient.family_name].filter(Boolean).join(' ');
}
