/**
 * Single-process test aggregation.
 *
 * `node --test` forks a child per file, and the sandbox this project is built in
 * refuses those spawns. Importing the files in one process runs exactly the same
 * assertions with no child processes involved.
 *
 * Files are picked up from this directory, so adding a `*.test.js` needs no edit
 * here. `app.test.js` boots the UI shell, so it is imported last on purpose.
 */

import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

const files = readdirSync(here)
  .filter((name) => name.endsWith('.test.js'))
  .sort((a, b) => {
    const last = (name) => (name.startsWith('app.') ? 1 : 0);
    return last(a) - last(b) || a.localeCompare(b);
  });

for (const file of files) {
  await import(pathToFileURL(join(here, file)).href);
}
