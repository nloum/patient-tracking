import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getHealth } from './api/generated';

function App() {
  const [status, setStatus] = useState('Checking API connection…');

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        await getHealth({ signal: controller.signal, throwOnError: true });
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
    <main>
      <h1>Patient Tracking</h1>
      <p role="status">{status}</p>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error(
    'React mount element #root is missing. Check frontend/index.html.',
  );
}
createRoot(root).render(<App />);
