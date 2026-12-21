import { spawn, spawnSync } from 'node:child_process';

const running = new Set();
const windows = process.platform === 'win32';
let interrupted;

export function handleSignals() {
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ]) {
    process.on(signal, () => {
      if (interrupted) return;
      interrupted = signal;
      process.exitCode = code;
      for (const command of running) command.stop();
    });
  }
}

export function throwIfInterrupted() {
  if (interrupted) throw new Error(`Interrupted by ${interrupted}.`);
}

export function start(
  file,
  args,
  { cwd, env, capture = false, cleanup = false } = {},
) {
  if (!cleanup) throwIfInterrupted();

  const child = spawn(file, args, {
    cwd,
    env,
    detached: !windows,
    stdio: ['inherit', capture ? 'pipe' : 'inherit', 'inherit'],
  });
  let stdout = '';
  let error;
  child.stdout?.setEncoding('utf8').on('data', (chunk) => {
    stdout += chunk;
  });
  child.on('error', (cause) => {
    error = cause;
  });

  const command = {
    child,
    result: new Promise((resolve) => {
      child.once('close', (code, signal) => {
        running.delete(command);
        resolve({ code, signal, error, stdout });
      });
    }),
    stop() {
      if (!child.pid || !running.has(command)) return;
      if (windows) {
        spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f']);
      } else {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch (error) {
          if (error.code !== 'ESRCH') throw error;
        }
      }
    },
  };
  running.add(command);
  return command;
}

export async function run(file, args, options) {
  const { code, signal, error, stdout } = await start(file, args, options)
    .result;
  if (!options?.cleanup) throwIfInterrupted();
  if (error) throw error;
  if (code !== 0) {
    throw new Error(`${file} ${args.join(' ')} failed (${signal ?? code}).`);
  }
  return stdout;
}

export function npm(args, options) {
  return run(process.execPath, [process.env.npm_execpath, ...args], options);
}
