// Live sync of one group's books between devices. Off until a device turns it on.
// PUT /api/sync/<groupId> {token, backup} stores the books; GET /api/sync/<groupId>?token=...&have=<head> reads them.
// The first PUT for a group sets its token; the server keeps only a SHA-256 of it.
// A PUT is kept only when its hash chain holds and it extends the stored books; otherwise 409 with the stored copy.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GENESIS = '0'.repeat(64);
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const CODE = /^\d{4,6}$/;
const TYPES = ['start', 'attendance', 'turn', 'loan', 'close'];

class HttpError extends Error {
  constructor(status, msg, body) { super(msg); this.status = status; this.body = body; }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((done, fail) => {
    if (Number(req.headers['content-length']) > limit) { fail(new HttpError(413, 'too large')); req.resume(); return; }
    const parts = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { fail(new HttpError(413, 'too large')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('end', () => done(Buffer.concat(parts)));
    req.on('error', () => fail(new HttpError(400, 'bad body')));
  });
}

const sha = (text) => createHash('sha256').update(text).digest('hex');

// same canonical form as src/chain.ts, so the server checks the very hashes the phone made
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => typeof v === 'string';

function goodEntry(e, i) {
  return isObj(e) && e.seq === i && str(e.id) && str(e.meetingId) && str(e.time) && TYPES.includes(e.type)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives)
    && str(e.chosenText) && str(e.mode) && (e.corrects === null || str(e.corrects)) && str(e.prevHash) && str(e.hash);
}

/** True when the backup has the app's shape, its chain holds, and every meeting start matches the group setup. */
export function verifyBackup(b) {
  if (!isObj(b) || !isObj(b.group) || !Array.isArray(b.group.members) || !Array.isArray(b.log)) return false;
  if (!b.log.every(goodEntry)) return false;
  let prev = GENESIS;
  for (const e of b.log) {
    const { hash, prevHash, ...body } = e;
    if (prevHash !== prev || sha(prevHash + canonical(body)) !== hash) return false;
    prev = hash;
  }
  const { lang: _lang, ...setup } = b.group;
  const digest = sha(canonical(setup));
  return b.log.every((e) => e.type !== 'start' || typeof e.values.groupHash !== 'string' || e.values.groupHash === digest);
}

const headOf = (log) => (log.length ? log[log.length - 1].hash : GENESIS);

/**
 * Returns handle(req, res, path) -> true when the path was a sync route.
 * opts: dir (data folder), maxBytes, perMinute, maxGroups, now (for tests).
 */
export function makeSync(opts = {}) {
  const dir = resolve(opts.dir ?? process.env.SYNC_DIR ?? fileURLToPath(new URL('./data', import.meta.url)));
  const maxBytes = opts.maxBytes ?? 4 * 1024 * 1024;
  const perMinute = opts.perMinute ?? 300;
  const maxGroups = opts.maxGroups ?? 2000;
  const now = opts.now ?? Date.now;
  const hits = new Map();
  const failures = new Map();
  const locks = new Map();
  let groups = null;

  const limited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > perMinute;
  };

  const file = (id) => join(dir, id + '.json');
  const load = async (id) => {
    try { return JSON.parse(await readFile(file(id), 'utf8')); } catch { return null; }
  };
  const save = async (id, rec) => {
    await mkdir(dir, { recursive: true });
    const tmp = file(id) + '.' + process.pid + '.tmp';
    await writeFile(tmp, JSON.stringify(rec));
    await rename(tmp, file(id));
  };
  // one write at a time per group, so two devices pushing together cannot both pass the prefix check
  const locked = (id, fn) => {
    const p = (locks.get(id) ?? Promise.resolve()).then(fn, fn);
    const tail = p.catch(() => {});
    locks.set(id, tail);
    tail.then(() => { if (locks.get(id) === tail) locks.delete(id); });
    return p;
  };

  const tokenOk = (rec, token) => {
    if (!str(token) || !TOKEN.test(token)) return false;
    const a = Buffer.from(sha(token), 'hex'), b = Buffer.from(rec.tokenHash, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const authorize = (id, rec, token, code) => {
    const t = now(), attempt = failures.get(id);
    if (attempt && attempt.reset > t && attempt.n >= 5) throw new HttpError(429, 'code attempts exceeded');
    const valid = tokenOk(rec, token) && str(code) && CODE.test(code) && str(rec.codeSalt) && str(rec.codeHash)
      && timingSafeEqual(scryptSync(code, rec.codeSalt, 32), Buffer.from(rec.codeHash, 'hex'));
    if (!valid) {
      const f = attempt && attempt.reset > t ? attempt : { n: 0, reset: t + 60000 };
      f.n++; failures.set(id, f);
      throw new HttpError(403, 'wrong group code');
    }
  };
  const copy = (rec) => ({ backup: rec.backup, count: rec.backup.log.length, head: headOf(rec.backup.log) });

  const get = async (id, url, req) => {
    const rec = await load(id);
    if (!rec) throw new HttpError(404, 'no such group');
    authorize(id, rec, url.searchParams.get('token'), req.headers['x-group-code']);
    const c = copy(rec);
    return url.searchParams.get('have') === c.head ? { count: c.count, head: c.head } : c;
  };

  const put = async (id, req) => {
    let body;
    try { body = JSON.parse((await readBody(req, maxBytes)).toString('utf8')); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'bad json'); }
    if (!isObj(body) || !str(body.token) || !TOKEN.test(body.token)) throw new HttpError(400, 'bad token');
    if (!verifyBackup(body.backup)) throw new HttpError(422, 'books do not verify');
    const backup = { group: body.backup.group, log: body.backup.log };
    return locked(id, async () => {
      const rec = await load(id);
      if (!rec) {
        groups ??= new Set((await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')));
        if (groups.size >= maxGroups) throw new HttpError(507, 'server full');
        groups.add(id + '.json');
        if (!str(body.code) || !CODE.test(body.code)) throw new HttpError(400, 'group code needs 4 to 6 digits');
        const codeSalt = randomBytes(16).toString('hex');
        await save(id, { tokenHash: sha(body.token), codeSalt, codeHash: scryptSync(body.code, codeSalt, 32).toString('hex'), backup, updated: new Date(now()).toISOString() });
        return { count: backup.log.length, head: headOf(backup.log) };
      }
      authorize(id, rec, body.token, body.code);
      const old = rec.backup.log;
      const grows = backup.log.length >= old.length && (old.length === 0 || backup.log[old.length - 1].hash === headOf(old));
      if (!grows) throw new HttpError(409, 'pull first', copy(rec));
      await save(id, { ...rec, backup, updated: new Date(now()).toISOString() });
      return { count: backup.log.length, head: headOf(backup.log) };
    });
  };

  return async function handle(req, res, path) {
    if (!path.startsWith('/api/sync/')) return false;
    const id = path.slice('/api/sync/'.length);
    try {
      if (!ID.test(id)) throw new HttpError(404, 'not found');
      const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (limited(xff[xff.length - 1] ?? req.socket.remoteAddress ?? '?')) throw new HttpError(429, 'too many requests');
      if (req.method === 'GET') send(res, 200, await get(id, new URL(req.url, 'http://x'), req));
      else if (req.method === 'PUT') send(res, 200, await put(id, req));
      else throw new HttpError(405, 'method');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent) send(res, status, e instanceof HttpError ? { error: e.message, ...e.body } : { error: 'server error' });
      else res.destroy();
    }
    return true;
  };
}
