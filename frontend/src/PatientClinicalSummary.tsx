import { useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import {
  getPatientSummary,
  type PatientClinicalSummary as ClinicalSummary,
} from './api/generated';
import { formatPatientName } from './patient-display';

export function PatientClinicalSummary({ patientId }: { patientId: string }) {
  const [summary, setSummary] = useState<ClinicalSummary>();
  const [requestPath, setRequestPath] = useState({ id: patientId });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSummary() {
      try {
        const { data } = await getPatientSummary({
          path: requestPath,
          signal: controller.signal,
          throwOnError: true,
        });
        if (!controller.signal.aborted) setSummary(data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }

    void loadSummary();
    return () => controller.abort();
  }, [requestPath]);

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
      <h2 id="patient-clinical-summary">Clinical summary</h2>
      {!summary && !failed && (
        <p className="summary-loading" role="status">
          <span className="summary-spinner" aria-hidden="true" />
          Loading summary…
        </p>
      )}
      {failed && (
        <>
          <p role="alert" className="save-error">
            Could not load the summary. Try again in a moment.
          </p>
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              setFailed(false);
              setRequestPath({ id: patientId });
            }}
          >
            Retry
          </button>
        </>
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
          {summary.narrative ? (
            <div className="patient-summary-narrative">
              <Markdown
                skipHtml
                disallowedElements={['a', 'img']}
                unwrapDisallowed
              >
                {summary.narrative.replace(
                  /(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|\+00:00)/gi,
                  '$1',
                )}
              </Markdown>
            </div>
          ) : (
            <p>There are no notes to summarize yet.</p>
          )}
        </>
      )}
    </section>
  );
}
