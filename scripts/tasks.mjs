import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { npm, run } from './process.mjs';

export const vite = 'node_modules/vite/bin/vite.js';
export const uvRun = ['run', '--locked'];
export const flask = ['flask', '--app', 'patient_tracking', 'run'];

export function backend(options) {
  return { ...options, cwd: resolve(options.cwd, 'backend') };
}

export function compose(args, options) {
  return run('docker', ['compose', ...args], options);
}

export function installNpm(prefix, options) {
  return npm(
    ['ci', '--prefix', prefix, '--prefer-offline', '--no-audit'],
    options,
  );
}

export function migrate(options, envFile = '.env') {
  return run(
    'uv',
    [...uvRun, '--env-file', envFile, 'alembic', 'upgrade', 'head'],
    backend(options),
  );
}

export function populate(options, envFile = '.env') {
  return run(
    'uv',
    [
      ...uvRun,
      '--env-file',
      envFile,
      'python',
      '-m',
      'devtools.seed_synthetic_patients',
    ],
    backend(options),
  );
}

export async function codegen(options) {
  await installNpm('frontend', options);
  await generate(options);
}

async function generate(options) {
  // Match CI and Docker: Flask-OpenAPI uses Python's HTTP status descriptions.
  await run(
    'uv',
    [
      ...uvRun,
      '--python',
      '3.12',
      'flask',
      '--app',
      'patient_tracking',
      'openapi',
      '--indent',
      '2',
      '--output',
      'openapi.json',
    ],
    backend(options),
  );
  await npm(['--prefix', 'frontend', 'run', 'codegen'], options);
  // Keep generated text identical to the LF checkout on Windows.
  for (const file of generatedPaths(options.cwd)) {
    const contents = readFileSync(file, 'utf8');
    const normalized = contents.replaceAll('\r\n', '\n');
    if (contents !== normalized) writeFileSync(file, normalized);
  }
}

export async function check(mode, options) {
  await installNpm('frontend', options);
  const ruff = ['--directory', 'backend', ...uvRun, 'ruff'];
  const biome = ['frontend/node_modules/@biomejs/biome/bin/biome'];
  if (mode === 'format') {
    await run('uv', [...ruff, 'format', '.'], options);
    await run(process.execPath, [...biome, 'format', '--write', '.'], options);
    return;
  }
  await run('uv', [...ruff, 'check', '.'], options);
  if (mode === 'check') {
    await run('uv', [...ruff, 'format', '--check', '.'], options);
  }
  const biomeCommand = mode === 'check' ? 'ci' : 'lint';
  await run(
    process.execPath,
    [...biome, biomeCommand, '--error-on-warnings', '.'],
    options,
  );
}

function generatedPaths(cwd) {
  const generated = resolve(cwd, 'frontend/src/api/generated');
  const clientFiles = readdirSync(generated, {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name))
    .sort();
  return [resolve(cwd, 'backend/openapi.json'), ...clientFiles];
}

function generatedFiles(cwd) {
  return new Map(generatedPaths(cwd).map((file) => [file, readFileSync(file)]));
}

export async function verify(options) {
  await check('check', options);
  const before = generatedFiles(options.cwd);
  await generate(options);
  if (!isDeepStrictEqual(before, generatedFiles(options.cwd))) {
    throw new Error(
      'Generated API files are out of date. Run npm run codegen and commit the result.',
    );
  }
  await npm(['--prefix', 'frontend', 'run', 'build'], options);
}
