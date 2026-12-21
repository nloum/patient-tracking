import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getHealth } from './api/generated';
import { PatientDetails } from './PatientDetails';
import { PatientList } from './PatientList';
import {
  ClinicalZone,
  defaultClinicalZone,
  patientsPath,
} from './patient-display';
import './styles.css';

const patientId = /^\/patients\/([^/]+)\/?$/.exec(
  window.location.pathname,
)?.[1];
const showingPatients =
  Boolean(patientId) || window.location.pathname === patientsPath;

function Dashboard() {
  return (
    <>
      <h1 id="dashboard-heading">Dashboard</h1>
      <a
        className="dashboard-card"
        href={patientsPath}
        aria-labelledby="patient-card-heading"
        aria-describedby="patient-card-description"
      >
        <div>
          <h2 id="patient-card-heading">Patients</h2>
          <p id="patient-card-description">
            Browse patient names, visits, and statuses.
          </p>
        </div>
        <span aria-hidden="true">→</span>
      </a>
    </>
  );
}

function App() {
  const [zone, setZone] = useState<string>();
  const [status, setStatus] = useState('Checking API connection…');

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const { data } = await getHealth({
          signal: controller.signal,
          throwOnError: true,
        });
        setZone(data.clinical_timezone);
        setStatus('API is online');
      } catch {
        if (!controller.signal.aborted) {
          setStatus(
            'Could not reach the API. Check that the API is running, then reload.',
          );
        }
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>Patient Tracking</span>
        </div>
        <nav aria-label="Main navigation">
          <a href="/" aria-current={showingPatients ? undefined : 'page'}>
            Dashboard
          </a>
          <a
            href={patientsPath}
            aria-current={showingPatients ? 'page' : undefined}
          >
            Patients
          </a>
        </nav>
      </header>
      <div className="app-layout">
        <aside className="sidebar" aria-label="Patient workspace">
          <nav aria-label="Workspace navigation">
            {showingPatients ? (
              <a href={patientId ? patientsPath : '#patient-list-heading'}>
                Patient list
              </a>
            ) : (
              <a href="#dashboard-heading">Overview</a>
            )}
          </nav>
          <p className="service-status" role="status">
            {status}
          </p>
        </aside>
        <main id="main" tabIndex={-1}>
          <div className="workspace">
            <p className="demo-warning">
              <strong>Unauthenticated demo.</strong> Do not enter real patient
              data. Notes may be sent to OpenAI.{' '}
              {zone && <>Clinical timezone: {zone}</>}
            </p>
            <ClinicalZone.Provider value={zone ?? defaultClinicalZone}>
              {patientId ? (
                <PatientDetails id={patientId} />
              ) : showingPatients ? (
                <>
                  <h1>Patients</h1>
                  <PatientList />
                </>
              ) : (
                <Dashboard />
              )}
            </ClinicalZone.Provider>
          </div>
        </main>
      </div>
    </>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error(
    'React mount element #root is missing. Check frontend/index.html.',
  );
}
document.title = `${patientId ? 'Patient details' : showingPatients ? 'Patients' : 'Dashboard'} | Patient Tracking`;
createRoot(root).render(<App />);
