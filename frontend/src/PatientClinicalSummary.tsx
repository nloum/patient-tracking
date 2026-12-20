import { useState } from 'react';
import {
  getPatientSummary,
  type PatientClinicalSummary as ClinicalSummary,
} from './api/generated';
import { formatPatientName } from './patient-display';

export function PatientClinicalSummary({ patientId }: { patientId: string }) {
  const [summary, setSummary] = useState<ClinicalSummary>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function loadSummary() {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await getPatientSummary({
        path: { id: patientId },
        throwOnError: true,
      });
      setSummary(data);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const fields = summary
    ? [
        ['Name', formatPatientName(summary)],
        ['Age', `${summary.age} years`],
        ['Blood type', summary.blood_type ?? 'Not recorded'],
        ['Conditions', summary.conditions.join(', ') || 'None listed'],
        ['Allergies', summary.allergies.join(', ') || 'None listed'],
      ]
    : [];

  return (
    <section
      className="detail-card patient-clinical-summary"
      aria-labelledby="patient-clinical-summary"
    >
      <div className="patient-clinical-summary-heading">
        <h2 id="patient-clinical-summary">Clinical summary</h2>
        <button
          type="button"
          className="secondary-action"
          disabled={loading}
          onClick={() => void loadSummary()}
        >
          {summary ? 'Refresh summary' : 'Generate summary'}
        </button>
      </div>
      {loading && <p role="status">Loading summary…</p>}
      {failed && (
        <p role="alert" className="save-error">
          Could not load the summary. Try again in a moment.
        </p>
      )}
      {summary && (
        <>
          <dl>
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <h3>AI-generated note narrative</h3>
          <p className="patient-summary-narrative">
            {summary.narrative ?? 'There are no notes to summarize yet.'}
          </p>
        </>
      )}
    </section>
  );
}
