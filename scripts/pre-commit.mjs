import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { handleSignals, run, throwIfInterrupted } from './process.mjs';

handleSignals();
try {
  // Git may supply a separate index for a partial commit.
  const tree = (await run('git', ['write-tree'], { capture: true })).trim();
  const gitVars = (
    await run('git', ['rev-parse', '--local-env-vars'], { capture: true })
  )
    .trim()
    .split(/\s+/);
  const directory = mkdtempSync(join(tmpdir(), 'patient-tracking-staged-'));
  const snapshot = join(directory, 'repo');

  try {
    mkdirSync(snapshot);
    const indexOptions = {
      env: { ...process.env, GIT_INDEX_FILE: join(directory, 'index') },
    };
    await run('git', ['read-tree', tree], indexOptions);
    const prefix = `${snapshot.split(sep).join('/')}/`;
    await run(
      'git',
      ['checkout-index', '--all', `--prefix=${prefix}`],
      indexOptions,
    );

    const env = { ...process.env };
    for (const name of gitVars) delete env[name];
    delete env.SYSTEM_BASE_URL;
    const staged = { cwd: snapshot, env };
    const stagedScripts = pathToFileURL(`${join(snapshot, 'scripts')}${sep}`);
    const stagedProcesses = await import(new URL('process.mjs', stagedScripts));
    const { verify } = await import(new URL('tasks.mjs', stagedScripts));
    const { systemTests } = await import(
      new URL('system-tests.mjs', stagedScripts)
    );
    stagedProcesses.handleSignals();
    throwIfInterrupted();
    await verify(staged);
    await systemTests(staged, []);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode ||= 1;
}
