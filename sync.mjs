// Live sync of one group's books between devices. Off until a device turns it on.
// PUT /api/sync/<groupId> {token, backup} stores the books; GET /api/sync/<groupId>?have=<head> with Authorization: Bearer <token> reads them.
// The first PUT for a group sets its token; the server keeps only a SHA-256 of it.
// A PUT is kept only when its hash chain holds and it extends the stored books; otherwise 409 with the stored copy.
import { checkMeetingEvents } from './meeting-rules.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GENESIS = '0'.repeat(64);
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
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
      if (size > limit) { parts.length = 0; fail(new HttpError(413, 'too large')); return; }
      parts.push(c);
    });
    req.on('end', () => done(Buffer.concat(parts)));
    req.on('error', () => fail(new HttpError(400, 'bad body')));
  });
}

const sha = (text) => createHash('sha256').update(text).digest('hex');
const setupDigest = ({ lang: _lang, ...setup }) => sha(canonical(setup));

// same canonical form as src/chain.ts, so the server checks the very hashes the phone made
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => typeof v === 'string';
const money = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

// Match the browser restore validator: a valid hash alone does not make money data valid.
function goodGroup(g) {
  if (!isObj(g) || !str(g.name) || !['te', 'hi', 'en'].includes(g.lang) || !money(g.savingsAmount) || !money(g.rate) || !money(g.absenceFine) || !Array.isArray(g.members)) return false;
  const ids = new Set();
  return g.members.every((m) => {
    if (!isObj(m) || !str(m.id) || !str(m.name) || !str(m.code) || ids.has(m.id)) return false;
    ids.add(m.id);
    return money(m.openingSavings) && money(m.openingLoan) && money(m.instalment);
  });
}

function goodValues(e, members) {
  if (e.member !== null && !members.has(e.member)) return false;
  const v = e.values;
  if (e.type === 'turn') return ['savings', 'principal', 'interest', 'fine'].every((k) => money(v[k])) && (v.applied === undefined || money(v.applied));
  if (e.type === 'loan') return money(v.amount) && v.amount > 0 && money(v.months) && v.months >= 1 && (v.rate === undefined || (money(v.rate) && v.rate < 1));
  if (e.type === 'attendance') return ['present', 'absent', 'unmarked'].includes(v.status);
  if (e.type === 'start') return str(v.date);
  return true;
}

function goodEntry(e, i) {
  return isObj(e) && e.seq === i && str(e.id) && str(e.meetingId) && str(e.time) && TYPES.includes(e.type)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives) && e.alternatives.every(str)
    && str(e.chosenText) && (e.mode === 'voice' || e.mode === 'keypad') && (e.corrects === null || str(e.corrects)) && str(e.prevHash) && str(e.hash);
}

/** True when the backup has the app's shape, its chain holds, and every meeting start matches the group setup. */
export function verifyBackup(b) {
  if (!isObj(b) || !goodGroup(b.group) || !Array.isArray(b.log)) return false;
  const members = new Set(b.group.members.map((m) => m.id));
  if (!b.log.every((e, i) => goodEntry(e, i) && goodValues(e, members)) || !checkMeetingEvents(b.log).ok) return false;
  let prev = GENESIS;
  const ids = new Set();
  for (const e of b.log) {
    const { hash, prevHash, ...body } = e;
    if (ids.has(e.id) || prevHash !== prev || sha(prevHash + canonical(body)) !== hash) return false;
    ids.add(e.id);
    prev = hash;
  }
  const digest = setupDigest(b.group);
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
  const locks = new Map();
  let groups = null;
  let groupInit = null;

  const limited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset < t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > perMinute;
  };

  const file = (id) => join(dir, id + '.json');
  const load = async (id) => {
    try { return JSON.parse(await readFile(file(id), 'utf8')); }
    catch (e) {
      // Never treat a corrupt or unreadable financial record as an empty group.
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  };
  const save = async (id, rec) => {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = file(id) + '.' + process.pid + '.tmp';
    await writeFile(tmp, JSON.stringify(rec), { mode: 0o600 });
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
  const copy = (rec) => ({ backup: rec.backup, count: rec.backup.log.length, head: headOf(rec.backup.log) });

  const get = async (id, url, authorization) => {
    const rec = await load(id);
    if (!rec) throw new HttpError(404, 'no such group');
    // Keep old installed clients working; new clients never send tokens in query strings.
    const token = authorization === undefined ? url.searchParams.get('token') : /^Bearer ([A-Za-z0-9_-]+)$/i.exec(authorization)?.[1];
    if (!tokenOk(rec, token)) throw new HttpError(403, 'wrong token');
    const c = copy(rec);
    const expected = url.searchParams.get('setup');
    const setup = setupDigest(rec.backup.group);
    return url.searchParams.get('have') === c.head && (expected === null || expected === setup)
      ? { count: c.count, head: c.head, setup }
      : { ...c, setup };
  };

  const put = async (id, req) => {
    let body;
    try { body = JSON.parse((await readBody(req, maxBytes)).toString('utf8')); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'bad json'); }
    if (!isObj(body) || !str(body.token) || !TOKEN.test(body.token)) throw new HttpError(400, 'bad token');
    let valid = false;
    try { valid = verifyBackup(body.backup); } catch { /* malformed/deeply nested input is not a valid backup */ }
    if (!valid) throw new HttpError(422, 'books do not verify');
    const backup = { group: body.backup.group, log: body.backup.log };
    return locked(id, async () => {
      const rec = await load(id);
      if (!rec) {
        // Share one initialization across concurrent first-time groups. Reserve
        // the slot synchronously before any await; release it if persistence fails.
        if (!groups) {
          groupInit ??= readdir(dir).catch((e) => { if (e.code === 'ENOENT') return []; throw e; })
            .then((files) => new Set(files.filter((f) => f.endsWith('.json'))))
            .catch((e) => { groupInit = null; throw e; });
          groups = await groupInit;
        }
        if (groups.size >= maxGroups) throw new HttpError(507, 'server full');
        groups.add(id + '.json');
        try { await save(id, { tokenHash: sha(body.token), backup, updated: new Date(now()).toISOString() }); }
        catch (e) { groups.delete(id + '.json'); throw e; }
        return { count: backup.log.length, head: headOf(backup.log) };
      }
      if (!tokenOk(rec, body.token)) throw new HttpError(403, 'wrong token');
      if (setupDigest(rec.backup.group) !== setupDigest(backup.group)) throw new HttpError(409, 'group setup differs', copy(rec));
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
      if (req.method === 'GET') send(res, 200, await get(id, new URL(req.url, 'http://x'), req.headers.authorization));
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
