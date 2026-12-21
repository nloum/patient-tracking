import { resolve } from 'node:path';
import { handleSignals, run } from './process.mjs';
import { setupLocalEnv } from './setup-local-env.mjs';
import { composeSmoke, systemTests } from './system-tests.mjs';
import {
  backend,
  check,
  codegen,
  compose,
  flask,
  installNpm,
  migrate,
  populate,
  uvRun,
  verify,
  vite,
} from './tasks.mjs';

const [command, ...args] = process.argv.slice(2);
const options = { cwd: process.cwd(), env: process.env };

function setup() {
  setupLocalEnv(
    resolve('backend/.env.example'),
    resolve('backend/.env'),
    process.env.POSTGRES_PORT || '5432',
  );
}

const commands = {
  'setup-local-env': setup,
  async infra() {
    setup();
    await compose(['up', ...args, 'postgres'], options);
  },
  api: () =>
    run(
      'uv',
      [...uvRun, '--env-file', '.env', ...flask, ...args],
      backend(options),
    ),
  async web() {
    await installNpm('frontend', options);
    await run(
      process.execPath,
      [vite, '--host', '127.0.0.1', '--port', '5173', '--strictPort', ...args],
      {
        ...options,
        cwd: resolve('frontend'),
      },
    );
  },
  migrate: () => migrate(options),
  populate: () => populate(options),
  codegen: () => codegen(options),
  lint: () => check('lint', options),
  format: () => check('format', options),
  check: () => check('check', options),
  verify: () => verify(options),
  'test-system': () => systemTests(options, args),
  'test-compose': () => composeSmoke(options),
};

handleSignals();
try {
  if (!Object.hasOwn(commands, command))
    throw new Error(`Unknown command: ${command}`);
  await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode ||= 1;
}
