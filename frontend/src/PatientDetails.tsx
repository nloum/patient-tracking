import { type ReactNode, useEffect, useState } from 'react';
import { type PatientResponse, getPatient } from './api/generated';
import { PatientClinicalSummary } from './PatientClinicalSummary';
import { PatientForm } from './PatientForm';
import { PatientNotes } from './PatientNotes';
import {
  formatPatientDate,
  formatPatientName,
  patientsPath,
} from './patient-display';

type DetailResult =
  | { type: 'loading' }
  | { type: 'missing' }
  | { type: 'error'; message: string }
  | { type: 'ready'; patient: PatientResponse };

function DetailField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children || <span className="unspecified">Not recorded</span>}</dd>
    </div>
  );
}

function MedicalList({ items }: { items: string[] }) {
  if (!items.length) {
    return <span className="unspecified">None listed</span>;
  }
  return <>{items.join(', ')}</>;
}

export function PatientDetails({ id }: { id: string }) {
  const [result, setResult] = useState<DetailResult>({ type: 'loading' });
  const [requestPath, setRequestPath] = useState({ id });
  const [editing, setEditing] = useState(false);
  const [summaryRevision, setSummaryRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPatient() {
      try {
        const { data, response } = await getPatient({
          path: requestPath,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (data) {
          setResult({ type: 'ready', patient: data });
        } else if (response?.status === 404 || response?.status === 422) {
          setResult({ type: 'missing' });
        } else {
          setResult({
            type: 'error',
            message: response
              ? 'Could not load the patient. Try again in a moment.'
              : 'Could not reach the server. Check your connection and try again.',
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({
            type: 'error',
            message:
              'Could not load the patient. Check your connection and try again.',
          });
        }
      }
    }

    void loadPatient();
    return () => controller.abort();
  }, [requestPath]);

  const patient = result.type === 'ready' ? result.patient : null;
  const address = patient?.address;

  return (
    <div className="patient-detail">
      <a className="back-link" href={patientsPath}>
        ← Back to patients
      </a>
      <div className="patient-detail-heading">
        <h1>{patient ? formatPatientName(patient) : 'Patient details'}</h1>
        {patient && (
          <button
            type="button"
            className="secondary-action edit-patient"
            onClick={() => setEditing(true)}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m16 4 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z" />
            </svg>
            Edit patient
          </button>
        )}
      </div>
      {result.type === 'loading' && (
        <p aria-live="polite">Loading patient details…</p>
      )}
      {result.type === 'missing' && (
        <p role="alert">
          This patient could not be found. Check the link or return to the
          patient list.
        </p>
      )}
      {result.type === 'error' && (
        <div className="patient-detail-error">
          <p role="alert">{result.message}</p>
          <button
            className="secondary-action"
            type="button"
            onClick={() => {
              setResult({ type: 'loading' });
              setRequestPath({ id });
            }}
          >
            Retry
          </button>
        </div>
      )}
      {patient && (
        <section className="patient-detail-grid" aria-label="Chart details">
          <section className="detail-card" aria-labelledby="patient-overview">
            <h2 id="patient-overview">Overview</h2>
            <dl>
              <DetailField label="Birth date">
                <time dateTime={patient.birth_date}>
                  {formatPatientDate(patient.birth_date)}
                </time>
              </DetailField>
              <DetailField label="Age">{`${patient.age} years`}</DetailField>
              <DetailField label="Last visit">
                {patient.last_visit && (
                  <time dateTime={patient.last_visit}>
                    {formatPatientDate(patient.last_visit)}
                  </time>
                )}
              </DetailField>
              <DetailField label="Status">
                {patient.status.trim() ? (
                  <span className="patient-status">{patient.status}</span>
                ) : (
                  <span className="unspecified">Not set</span>
                )}
              </DetailField>
            </dl>
          </section>
          <section className="detail-card" aria-labelledby="patient-medical">
            <h2 id="patient-medical">Medical details</h2>
            <dl>
              <DetailField label="Blood type">{patient.blood_type}</DetailField>
              <DetailField label="Allergies">
                <MedicalList items={patient.allergies} />
              </DetailField>
              <DetailField label="Conditions">
                <MedicalList items={patient.conditions} />
              </DetailField>
            </dl>
          </section>
          <section className="detail-card" aria-labelledby="patient-contact">
            <h2 id="patient-contact">Contact information</h2>
            <dl>
              <DetailField label="Email">
                {patient.contact_info?.email}
              </DetailField>
              <DetailField label="Phone">
                {patient.contact_info?.phone}
              </DetailField>
            </dl>
          </section>
          <section className="detail-card" aria-labelledby="patient-address">
            <h2 id="patient-address">Address</h2>
            {address ? (
              <dl>
                <DetailField label="Street address">
                  {[address.line1, address.line2].filter(Boolean).join(', ')}
                </DetailField>
                <DetailField label="City">{address.city}</DetailField>
                <DetailField label="State or region">
                  {address.region}
                </DetailField>
                <DetailField label="Postal code">
                  {address.postal_code}
                </DetailField>
                <DetailField label="Country">{address.country}</DetailField>
              </dl>
            ) : (
              <p className="unspecified">Not recorded</p>
            )}
          </section>
        </section>
      )}
      {patient && (
        <>
          <PatientClinicalSummary
            key={`${patient.id}:${summaryRevision}`}
            patientId={patient.id}
          />
          <PatientNotes
            key={patient.id}
            patientId={patient.id}
            onChanged={() => setSummaryRevision((revision) => revision + 1)}
          />
        </>
      )}
      {patient && editing && (
        <PatientForm
          patient={patient}
          onDismiss={() => setEditing(false)}
          onSaved={(updated) => {
            setResult({ type: 'ready', patient: updated });
            setSummaryRevision((revision) => revision + 1);
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
