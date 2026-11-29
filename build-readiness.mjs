// Deployment readiness is separate from process liveness. No credentials, network
// calls or financial records are needed to check the built frontend.
const asset = p => typeof p === 'string' && /^assets\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/.test(p) && !p.split('/').some(s => s === '.' || s === '..');
export function requiredBuildFiles(html, manifest) {
  if (typeof html !== 'string' || !manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return null;
  const entry = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map(m => m[1]);
  if (!entry.length || !entry.every(asset) || !entry.some(p => p.endsWith('.js'))) return null;
  const files = new Set();
  for (const item of Object.values(manifest)) {
    if (!item || typeof item !== 'object' || !asset(item.file)) return null;
    if (item.css !== undefined && !Array.isArray(item.css)) return null;
    if (item.assets !== undefined && !Array.isArray(item.assets)) return null;
    for (const file of [item.file, ...(item.css ?? []), ...(item.assets ?? [])]) {
      if (!asset(file)) return null;
      files.add(file);
    }
  }
  if (entry.some(p => !files.has(p))) return null;
  return ['index.html','asset-manifest.json','sw.js','byte-range.mjs','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png',...files];
}
export async function buildReady(readText, fileExists) {
  try {
    const [html, raw] = await Promise.all([readText('index.html'),readText('asset-manifest.json')]);
    const required = requiredBuildFiles(html, JSON.parse(raw));
    return !!required && (await Promise.all(required.map(fileExists))).every(Boolean);
  } catch { return false; }
}
