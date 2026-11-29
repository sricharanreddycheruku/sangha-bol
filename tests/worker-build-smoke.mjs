import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stampWorker } from '../scripts/stamp-worker.mjs';

test('worker version is deterministic and changes with the deployed bundle', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sangha-worker-'));
  try {
    await mkdir(join(dir, 'voice'));
    await writeFile(join(dir, 'sw.js'), "const VERSION = 'build';\n");
    await writeFile(join(dir, 'index.html'), 'first shell');
    await writeFile(join(dir, 'asset-manifest.json'), '{}');
    await writeFile(join(dir, 'voice/manifest.json'), '{}');
    await writeFile(join(dir, 'byte-range.mjs'), 'export const version = 1');
    const a = await stampWorker(dir);
    assert.match(a, /^[a-f0-9]{20}$/);
    assert.equal(await stampWorker(dir), a);
    await writeFile(join(dir, 'index.html'), 'second shell');
    const b = await stampWorker(dir);
    assert.notEqual(a, b);
    assert.match(await readFile(join(dir, 'sw.js'), 'utf8'), new RegExp(b));
    await writeFile(join(dir, 'voice/manifest.json'), '{"te":{}}');
    const c = await stampWorker(dir);
    assert.notEqual(c, b);
    await writeFile(join(dir, 'byte-range.mjs'), 'export const version = 2');
    assert.notEqual(await stampWorker(dir), c);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
