import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { parseEnv } from 'node:util';
import { npm, start, throwIfInterrupted } from './process.mjs';
import { setupLocalEnv } from './setup-local-env.mjs';
import {
  backend,
  compose,
  flask,
  installNpm,
  migrate,
  populate,
  uvRun,
  vite,
} from './tasks.mjs';

async function withCompose(options, test) {
  const directory = mkdtempSync(join(tmpdir(), 'patient-tracking-'));
  const envFile = join(directory, 'test.env');
  const env = {
    ...options.env,
    PATIENT_TRACKING_ENV_FILE: envFile,
    COMPOSE_PROJECT_NAME: `patient-tracking-test-${randomUUID()}`,
    POSTGRES_PORT: '',
    API_PORT: '',
    WEB_PORT: '',
  };
  const isolated = { ...options, env };
  try {
    setupLocalEnv(resolve(options.cwd, 'backend/.env.example'), envFile);
    await test(isolated, envFile);
  } finally {
    try {
      await compose(['down', '--volumes', '--rmi', 'local'], {
        ...isolated,
        cleanup: true,
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

async function portFor(service, port, options) {
  const address = await compose(['port', service, String(port)], {
    ...options,
    capture: true,
  });
  return address.trim();
}

async function allocatePorts() {
  const listeners = [createServer(), createServer()];
  try {
    return await Promise.all(
      listeners.map(async (server) => {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        return server.address().port;
      }),
    );
  } finally {
    await Promise.all(
      listeners.map((server) => new Promise((done) => server.close(done))),
    );
  }
}

async function stubUrl(stub) {
  const lines = createInterface({ input: stub.child.stdout });
  try {
    return await Promise.race([
      once(lines, 'line').then(([line]) => line),
      stub.result.then(() => {
        throw new Error('The local OpenAI stub exited before it was ready.');
      }),
      delay(5000, undefined, { ref: false }).then(() => {
        throw new Error('The local OpenAI stub did not become ready.');
      }),
    ]);
  } finally {
    lines.close();
  }
}

async function waitFor(url, services = []) {
  for (let attempt = 0; attempt < 30; attempt++) {
    throwIfInterrupted();
    if (
      services.some(
        ({ child }) =>
          !child.pid || child.exitCode !== null || child.signalCode,
      )
    ) {
      throw new Error(`A local server exited before ${url} was ready.`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return response;
      await response.body?.cancel();
    } catch {
      // Servers may be listening before their dependencies are ready.
    }
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${url}.`);
}

async function browserTests(options, args) {
  await installNpm('tests/system', options);
  await npm(['--prefix', 'tests/system', 'run', 'install-browser'], {
    ...options,
    env: { ...options.env, PLAYWRIGHT_SKIP_BROWSER_GC: '1' },
  });
  await npm(['--prefix', 'tests/system', 'test', '--', ...args], options);
}

export async function systemTests(options, args) {
  if (options.env.SYSTEM_BASE_URL) {
    await browserTests(options, args);
    return;
  }

  await withCompose(options, async (isolated, envFile) => {
    await compose(['up', '--detach', '--wait', 'postgres'], isolated);
    const address = await portFor('postgres', 5432, isolated);
    const { POSTGRES_PASSWORD: password } = parseEnv(
      readFileSync(envFile, 'utf8'),
    );
    const env = {
      ...isolated.env,
      DATABASE_URL: `postgresql+psycopg://patient_tracking:${password}@${address}/patient_tracking`,
      CLINICAL_TIMEZONE: 'America/Chicago',
    };
    await migrate({ ...isolated, env }, envFile);
    await populate({ ...isolated, env }, envFile);
    await installNpm('frontend', isolated);

    const [apiPort, webPort] = await allocatePorts();
    const webUrl = `http://127.0.0.1:${webPort}`;
    const stub = start(process.execPath, ['tests/system/openai-stub.mjs'], {
      ...isolated,
      capture: true,
    });
    const running = [stub];
    try {
      env.OPENAI_BASE_URL = await stubUrl(stub);
      env.OPENAI_API_KEY = 'system-test-placeholder';
      env.OPENAI_SUMMARY_MODEL = 'system-test-model';
      running.push(
        start(
          'uv',
          [
            ...uvRun,
            '--env-file',
            envFile,
            ...flask,
            '--no-reload',
            '--host',
            '127.0.0.1',
            '--port',
            String(apiPort),
          ],
          {
            ...backend(isolated),
            env,
          },
        ),
        start(
          process.execPath,
          [
            vite,
            '--host',
            '127.0.0.1',
            '--port',
            String(webPort),
            '--strictPort',
          ],
          {
            ...isolated,
            cwd: resolve(isolated.cwd, 'frontend'),
            env: { ...env, API_PROXY_TARGET: `http://127.0.0.1:${apiPort}` },
          },
        ),
      );
      const response = await waitFor(`${webUrl}/api/v1/health`, running);
      await response.body?.cancel();
      await browserTests(
        { ...isolated, env: { ...env, SYSTEM_BASE_URL: webUrl } },
        args,
      );
    } finally {
      for (const service of running) service.stop();
      await Promise.all(running.map((service) => service.result));
    }
  });
}

export async function composeSmoke(options) {
  await withCompose(options, async (isolated) => {
    await compose(['up', '--detach', '--wait', 'postgres'], isolated);
    const services = await compose(
      ['ps', '--status', 'running', '--services'],
      {
        ...isolated,
        capture: true,
      },
    );
    if (services.trim() !== 'postgres') {
      throw new Error(
        `Expected only PostgreSQL to be running, got: ${services}`,
      );
    }
    await compose(
      ['up', '--build', '--wait', '--wait-timeout', '120'],
      isolated,
    );
    const apiUrl = `http://${await portFor('backend', 5000, isolated)}`;
    const webUrl = `http://${await portFor('frontend', 5173, isolated)}`;
    const health = await (await waitFor(`${apiUrl}/api/v1/health`)).json();
    const html = await (await waitFor(webUrl)).text();
    const patients = await (await waitFor(`${webUrl}/api/patients`)).json();
    if (
      health.status !== 'ok' ||
      !html.includes('Patient Tracking') ||
      patients.patients?.length !== 0
    ) {
      throw new Error(
        'Expected a healthy API, the frontend, and an empty patient list.',
      );
    }
  });
}
