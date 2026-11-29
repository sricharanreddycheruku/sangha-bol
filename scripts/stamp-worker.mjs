// The worker must change whenever the production shell changes, even when
// public/sw.js itself was not edited. No external build dependencies.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function stampWorker(dir) {
  const path = join(dir, 'sw.js');
  const source = (await readFile(path, 'utf8')).replace(/const VERSION = '[^']+';/, "const VERSION = 'build';");
  if (!source.includes("const VERSION = 'build';")) throw new Error('Worker version marker missing');
  const hash = createHash('sha256');
  hash.update(source);
  for (const name of ['index.html', 'asset-manifest.json', 'voice/manifest.json', 'byte-range.mjs']) {
    hash.update('\0' + name + '\0');
    hash.update(await readFile(join(dir, name)));
  }
  const version = hash.digest('hex').slice(0, 20);
  await writeFile(path, source.replace("const VERSION = 'build';", "const VERSION = '" + version + "';"));
  return version;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log('Offline build:', await stampWorker(resolve(process.argv[2] ?? 'dist')));
}
