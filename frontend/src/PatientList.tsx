import { type FormEvent, useEffect, useState } from 'react';
import {
  type PatientSearch,
  type PatientSearchPage,
  searchPatients,
} from './api/generated';
import { PatientForm } from './PatientForm';
import {
  formatPatientDate,
  formatPatientName,
  patientPath,
} from './patient-display';

const columns = [
  ['name', 'Name'],
  ['last_visit', 'Last visit'],
  ['status', 'Status'],
] as const;
const pageSizes = [10, 25, 50, 100];

type Cursor = NonNullable<PatientSearch['cursor']> | null;
type SortField = NonNullable<PatientSearch['sort_by']>;

type ListResult =
  | { type: 'loading' }
  | { type: 'error' }
  | { type: 'ready'; page: PatientSearchPage };

export function PatientList() {
  const [cursors, setCursors] = useState<Cursor[]>([null]);
  const [pageSize, setPageSize] = useState(25);
  const [filters, setFilters] = useState<PatientSearch>({});
  const [sort, setSort] = useState<
    Pick<PatientSearch, 'sort_by' | 'descending'>
  >({});
  const [result, setResult] = useState<ListResult>({ type: 'loading' });
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadPage() {
      try {
        const { data } = await searchPatients({
          body: {
            ...filters,
            ...sort,
            cursor: cursors.at(-1),
            page_size: pageSize,
          },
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
  }, [cursors, filters, sort, pageSize]);

  function goToPage(nextCursors: Cursor[]) {
    setResult({ type: 'loading' });
    setCursors(nextCursors);
  }

  function sortPatients(field: SortField) {
    setSort({
      sort_by: field,
      descending: sort.sort_by === field && !sort.descending,
    });
    goToPage([null]);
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
  const rowCount = result.type === 'ready' ? result.page.patients.length : 0;
  const firstRow = (cursors.length - 1) * pageSize + 1;
  const canGoBack = cursors.length > 1 && result.type !== 'loading';

  return (
    <section className="directory" aria-labelledby="patient-list-heading">
      <div className="directory-heading">
        <h2 id="patient-list-heading">Patient list</h2>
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
                {columns.map(([field, label]) => {
                  const order =
                    sort.sort_by === field
                      ? sort.descending
                        ? 'descending'
                        : 'ascending'
                      : undefined;
                  return (
                    <th key={field} scope="col" aria-sort={order}>
                      <button
                        type="button"
                        className="sort-button"
                        onClick={() => sortPatients(field)}
                      >
                        {label}
                        <span aria-hidden="true">
                          {order === 'ascending'
                            ? '↑'
                            : order === 'descending'
                              ? '↓'
                              : '↕'}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {result.page.patients.map((patient) => (
                <tr key={patient.id}>
                  <th scope="row">
                    <a className="patient-link" href={patientPath(patient.id)}>
                      {formatPatientName(patient)}
                    </a>
                  </th>
                  <td>
                    {patient.last_visit ? (
                      <time dateTime={patient.last_visit}>
                        {formatPatientDate(patient.last_visit)}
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
        <div className="page-position" aria-live="polite">
          <span>Page {cursors.length}</span>
          {rowCount > 0 && (
            <span>
              Rows {firstRow}–{firstRow + rowCount - 1}
            </span>
          )}
        </div>
        <label className="page-size">
          Rows per page
          <select
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.currentTarget.value));
              goToPage([null]);
            }}
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="page-actions">
          {result.type === 'error' && (
            <button type="button" onClick={() => goToPage([...cursors])}>
              Retry
            </button>
          )}
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => goToPage([null])}
          >
            First
          </button>
          <button
            type="button"
            disabled={!canGoBack}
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
      <button
        type="button"
        className="primary-action add-patient"
        onClick={() => setCreating(true)}
      >
        <span aria-hidden="true">+</span>
        Add patient
      </button>
      {creating && (
        <PatientForm
          onDismiss={() => setCreating(false)}
          onSaved={(patient) => window.location.assign(patientPath(patient.id))}
        />
      )}
    </section>
  );
}
