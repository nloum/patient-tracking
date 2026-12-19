import { type FormEvent, useEffect, useState } from 'react';
import {
  type PatientPage,
  type PatientSearch,
  searchPatients,
} from './api/generated';
import { formatPatientName } from './patient-display';

const visitDate = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

type ListResult =
  | { type: 'loading' }
  | { type: 'error' }
  | { type: 'ready'; page: PatientPage };

export function PatientList() {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [filters, setFilters] = useState<PatientSearch>({});
  const [result, setResult] = useState<ListResult>({ type: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    async function loadPage() {
      try {
        const { data } = await searchPatients({
          body: { ...filters, cursor: cursors.at(-1) },
          signal: controller.signal,
          throwOnError: true,
        });
        if (!controller.signal.aborted) {
          setResult({ type: 'ready', page: data });
        }
      } catch {
        if (!controller.signal.aborted) {
          setResult({ type: 'error' });
        }
      }
    }

    void loadPage();
    return () => controller.abort();
  }, [cursors, filters]);

  function goToPage(nextCursors: (string | null)[]) {
    setResult({ type: 'loading' });
    setCursors(nextCursors);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const visit = fields.get('visit');
    setFilters({
      name: String(fields.get('name') ?? '').trim(),
      status: String(fields.get('status') ?? '').trim(),
      visit: visit === 'recorded' || visit === 'unrecorded' ? visit : 'any',
    });
    goToPage([null]);
  }

  const nextCursor = result.type === 'ready' ? result.page.next_cursor : null;

  return (
    <section className="directory" aria-labelledby="patient-list-heading">
      <div className="directory-heading">
        <h2 id="patient-list-heading">Patient list</h2>
        {result.type === 'ready' && (
          <p>
            {result.page.patients.length}{' '}
            {result.page.patients.length === 1 ? 'patient' : 'patients'} on this
            page
          </p>
        )}
      </div>
      <search aria-label="Filter patients">
        <form
          className="patient-filters"
          onSubmit={applyFilters}
          onReset={() => {
            setFilters({});
            goToPage([null]);
          }}
        >
          <label>
            Patient name
            <input type="search" name="name" />
          </label>
          <label>
            Status
            <input type="text" name="status" />
          </label>
          <label>
            Last visit
            <select name="visit" defaultValue="any">
              <option value="any">Any visit</option>
              <option value="recorded">Visit recorded</option>
              <option value="unrecorded">No visit recorded</option>
            </select>
          </label>
          <div className="page-actions">
            <button type="submit">Search</button>
            <button type="reset">Clear</button>
          </div>
        </form>
      </search>
      {result.type === 'loading' && (
        <p className="list-message" aria-live="polite">
          Loading patients…
        </p>
      )}
      {result.type === 'error' && (
        <p className="list-message" role="alert">
          Could not load patients. Check that the API is running, then choose
          Retry.
        </p>
      )}
      {result.type === 'ready' &&
        (result.page.patients.length === 0 ? (
          <p className="list-message">No patients match these filters.</p>
        ) : (
          <table
            data-testid="patient-list"
            aria-labelledby="patient-list-heading"
          >
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Last visit</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {result.page.patients.map((patient) => (
                <tr key={patient.id}>
                  <th scope="row">{formatPatientName(patient)}</th>
                  <td>
                    {patient.last_visit ? (
                      <time dateTime={patient.last_visit}>
                        {visitDate.format(new Date(patient.last_visit))}
                      </time>
                    ) : (
                      <span className="unspecified">Not recorded</span>
                    )}
                  </td>
                  <td>
                    {patient.status.trim() ? (
                      <span className="patient-status">{patient.status}</span>
                    ) : (
                      <span className="unspecified">Not set</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      <nav className="pagination" aria-label="Patient list pages">
        <span aria-live="polite">Page {cursors.length}</span>
        <div className="page-actions">
          {result.type === 'error' && (
            <button type="button" onClick={() => goToPage([...cursors])}>
              Retry
            </button>
          )}
          <button
            type="button"
            disabled={cursors.length === 1 || result.type === 'loading'}
            onClick={() => goToPage(cursors.slice(0, -1))}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={nextCursor === null}
            onClick={() => {
              if (nextCursor !== null) {
                goToPage([...cursors, nextCursor]);
              }
            }}
          >
            Next
          </button>
        </div>
      </nav>
    </section>
  );
}
