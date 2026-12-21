import { randomBytes } from 'node:crypto';
import {
  existsSync,
  linkSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

export function setupLocalEnv(template, destination, port = '5432') {
  if (existsSync(destination)) return;

  let temporaryDirectory;
  try {
    const password = randomBytes(24).toString('hex');
    const contents = readFileSync(template, 'utf8')
      .replace('localhost:5432', () => `localhost:${port}`)
      .replaceAll('replace_me', password);

    // Publish the complete file atomically, without replacing an existing one.
    temporaryDirectory = mkdtempSync(join(dirname(destination), '.env.'));
    const pending = join(temporaryDirectory, 'pending');
    writeFileSync(pending, contents, { flag: 'wx', mode: 0o600 });
    try {
      linkSync(pending, destination);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  } catch (error) {
    throw new Error(
      `Could not create ${destination}. Check that ${template} exists and that the destination directory is writable. ${error.message}`,
    );
  } finally {
    if (temporaryDirectory) {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  }
}
