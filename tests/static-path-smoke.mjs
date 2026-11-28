import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { staticPath } from '../static-path.mjs';
const root = resolve('/tmp/sangha-static-test/dist');
test('serves only contained paths and maps the root to index.html', () => {
  assert.deepEqual(staticPath(root, '/assets/app.js'), { file: join(root, 'assets/app.js') });
  assert.deepEqual(staticPath(root, '/'), { file: join(root, 'index.html') });
  assert.deepEqual(staticPath(root, '/index.html'), { file: join(root, 'index.html') });
});
test('rejects traversal using encoded dots, slashes, backslashes and sibling-prefix paths', () => {
  for (const path of [
    '/../secret', '/%2e%2e/secret', '/%2e%2e%2fsecret',
    '/..%5csecret', '/%2e%2e%5csecret',
    '/%2e%2e%2fdist-secret/secret', '/..%2f..%2fdist-secret/secret'
  ]) assert.equal(staticPath(root, path), null, path);
});
test('malformed escapes and null bytes fail closed', () => {
  assert.equal(staticPath(root, '/%E0%A4%A'), 'bad');
  assert.equal(staticPath(root, '/secret%00.txt'), 'bad');
});
