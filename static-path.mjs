import { isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Resolve one URL pathname beneath a static root. Return 'bad' for malformed
 * percent escapes, null for traversal/outside-root paths, or the contained file. */
export function staticPath(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return 'bad'; }
  if (typeof decoded !== 'string' || decoded.includes('\0')) return 'bad';
  // Treat backslashes as separators even on POSIX so Windows-style traversal
  // strings are rejected consistently on every host platform.
  const file = resolve(root, '.' + decoded.replace(/\\/g, '/'));
  const rel = relative(resolve(root), file);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) return null;
  return { file: rel ? file : join(resolve(root), 'index.html') };
}

/** True only for the root itself or a descendant, not a sibling with a shared prefix. */
export function isWithin(root, candidate) {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
}
