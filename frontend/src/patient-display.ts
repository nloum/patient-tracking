import { createContext } from 'react';
import type { PatientSummary } from './api/generated';

export const defaultClinicalZone = 'America/New_York';
export const ClinicalZone = createContext(defaultClinicalZone);

export const patientsPath = '/patients/';

export function patientPath(id: string) {
  return `${patientsPath}${encodeURIComponent(id)}/`;
}

export function formatPatientName(
  patient: Pick<PatientSummary, 'given_names' | 'family_name'>,
) {
  return [patient.given_names, patient.family_name].filter(Boolean).join(' ');
}

const patientDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

export function formatPatientDate(value: string) {
  return patientDate.format(new Date(value));
}
