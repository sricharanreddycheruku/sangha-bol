// Live sync of one group's books between devices. Off until a device turns it on.
// PUT /api/sync/<groupId> {token, code, backup} stores books; GET uses Authorization: Bearer <token> and the X-Group-Code header.
// The link token and the separate group code are stored only as hashes.
// A PUT is kept only when its hash chain holds and it extends the stored books; otherwise 409 with the stored copy.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
const hashCode = promisify(scrypt);

const GENESIS = '0'.repeat(64);
const ID = /^[A-Za-z0-9_-]{8,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;
const CODE = /^\d{4,6}$/;
const TYPES = ['start', 'attendance', 'turn', 'loan', 'close', 'exit'];

class HttpError extends Error {
  constructor(status, msg, body) { super(msg); this.status = status; this.body = body; }
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...([408, 413, 503].includes(status) ? { Connection: 'close' } : {}), ...(status === 503 ? { 'Retry-After': '2' } : {}) });
  res.end(JSON.stringify(body));
}

function readBody(req, limit, timeoutMs) {
  return new Promise((done, fail) => {
    let parts = [], settled = false;
    let size = 0;
    let timer;
    const finish = (error) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) { parts = []; fail(error); req.resume(); }
      else { done(Buffer.concat(parts)); parts = []; }
    };
    req.on('data', (c) => {
      if (settled) return;
      size += c.length;
      if (size > limit) { finish(new HttpError(413, 'too large')); return; }
      parts.push(c);
    });
    req.on('end', () => finish());
    req.on('error', () => finish(new HttpError(400, 'bad body')));
    req.on('aborted', () => finish(new HttpError(400, 'aborted body')));
    timer = setTimeout(() => finish(new HttpError(408, 'body timed out')), timeoutMs);
    if (Number(req.headers['content-length']) > limit) finish(new HttpError(413, 'too large'));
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
const money = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
const rate = (v) => money(v) && v < 1;
const safeId = (v) => str(v) && v.length > 0 && v.length <= 128 && !(v in Object.prototype);

// Bound nesting before canonicalisation, and never accept object keys dangerous to a browser replay.
function safeShape(value) {
  const todo = [[value, 0]];
  let nodes = 0;
  while (todo.length) {
    const [v, depth] = todo.pop();
    if (++nodes > 1000000 || depth > 24) return false;
    if (str(v) && v.length > 20000) return false;
    if (v && typeof v === 'object') for (const k of Object.keys(v)) {
      if (['__proto__', 'constructor', 'prototype'].includes(k)) return false;
      todo.push([v[k], depth + 1]);
    }
  }
  return true;
}

function goodGroup(g) {
  if (!isObj(g) || !str(g.name) || !['te', 'hi', 'en'].includes(g.lang)
    || !['savingsAmount', 'absenceFine'].every((k) => money(g[k])) || !rate(g.rate) || !Array.isArray(g.members) || g.members.length > 200
    || (g.interest !== undefined && g.interest !== 'flat')) return false;
  const ids = new Set();
  return g.members.every((m) => {
    if (!isObj(m) || !safeId(m.id) || ids.has(m.id) || !str(m.name) || !str(m.code)
      || !['openingSavings', 'openingLoan', 'instalment'].every((k) => money(m[k]))) return false;
    ids.add(m.id); return true;
  });
}

function goodValues(e, members) {
  const v = e.values;
  if (e.member !== null && !members.has(e.member)) return false;
  if (['turn', 'loan', 'attendance', 'exit'].includes(e.type) && e.member === null) return false;
  if (e.type === 'turn') return ['savings', 'principal', 'interest', 'fine'].every((k) => money(v[k]))
    && (v.applied === undefined || (money(v.applied) && v.applied <= v.principal));
  if (e.type === 'loan') return money(v.amount) && v.amount > 0 && Number.isSafeInteger(v.months) && v.months >= 1
    && ['given', 'refused', 'next_month'].includes(v.decision) && str(v.purpose) && (v.rate === undefined || rate(v.rate));
  if (e.type === 'attendance') return ['present', 'absent', 'unmarked'].includes(v.status) && (v.event === undefined || (v.status === 'present' && ['late', 'left'].includes(v.event)));
  // a member leaving the group: savings back, loan taken off, payout = savings - loan (negative when she pays in)
  if (e.type === 'exit') return money(v.savings) && money(v.loan) && Number.isFinite(v.payout) && v.payout === v.savings - v.loan;
  if (e.type === 'close') return v.bank === undefined || money(v.bank);
  if (e.type === 'start') return str(v.date);
  return true;
}

function goodEntry(e, i) {
  return isObj(e) && e.seq === i && safeId(e.id) && safeId(e.meetingId) && str(e.time) && TYPES.includes(e.type)
    && (e.member === null || str(e.member)) && isObj(e.values) && Array.isArray(e.alternatives)
    && e.alternatives.every(str) && str(e.chosenText) && ['voice', 'keypad'].includes(e.mode) && (e.corrects === null || safeId(e.corrects)) && str(e.prevHash) && str(e.hash);
}

// Bound positive inputs before replay adds and reverses payments, including old corrected turns.
function boundedMoney(group, log) {
  const add = (total, value) => value <= Number.MAX_SAFE_INTEGER - total ? total + value : NaN;
  let savings = 0, loans = 0, payments = 0;
  for (const m of group.members) {
    savings = add(savings, m.openingSavings); loans = add(loans, m.openingLoan);
  }
  for (const e of log) {
    if (e.type === 'turn') {
      savings = add(savings, e.values.savings);
      for (const key of ['savings', 'principal', 'interest', 'fine']) payments = add(payments, e.values[key]);
    } else if (e.type === 'loan' && e.values.decision === 'given') loans = add(loans, e.values.amount);
  }
  return money(savings) && money(loans) && money(payments);
}

/** True when the backup has the app's shape, its chain holds, and every meeting start matches the group setup. */
export function verifyBackup(b) {
  if (!safeShape(b) || !isObj(b) || !goodGroup(b.group) || !Array.isArray(b.log) || b.log.length > 20000) return false;
  const members = new Set(b.group.members.map((m) => m.id));
  if (!b.log.every((e, i) => goodEntry(e, i) && goodValues(e, members))) return false;
  if (!boundedMoney(b.group, b.log)) return false;
  let prev = GENESIS;
  const ids = new Map(), meetings = new Set(), corrected = new Set();
  for (const e of b.log) {
    if (ids.has(e.id)) return false;
    if (e.type === 'start') { if (meetings.has(e.meetingId)) return false; meetings.add(e.meetingId); }
    else if (!meetings.has(e.meetingId)) return false;
    if (e.corrects !== null) {
      const old = ids.get(e.corrects);
      if (!old || e.type !== 'turn' || old.type !== e.type || old.member !== e.member || old.meetingId !== e.meetingId || corrected.has(e.corrects)) return false;
      corrected.add(e.corrects);
    }
    const { hash, prevHash, ...body } = e;
    if (prevHash !== prev || sha(prevHash + canonical(body)) !== hash) return false;
    prev = hash;
    ids.set(e.id, e);
  }
  // phone numbers and the bank due date are contact details, left out of the setup fingerprint as in src/chain.ts
  const { lang: _lang, phones: _phones, bankDue: _bankDue, leaders: _leaders, upi: _upi, quorum: _quorum, ...setup } = b.group;
  const digest = sha(canonical(setup));
  return b.log.every((e) => e.type !== 'start' || typeof e.values.groupHash !== 'string' || e.values.groupHash === digest);
}

const headOf = (log) => (log.length ? log[log.length - 1].hash : GENESIS);

/**
 * Returns handle(req, res, path) -> true when the path was a sync route.
 * opts: dir (data folder), maxBytes, bodyTimeoutMs, maxConcurrent, perMinute, maxGroups, now (for tests).
 */
export function makeSync(opts = {}) {
  const dir = resolve(opts.dir ?? process.env.SYNC_DIR ?? fileURLToPath(new URL('./data', import.meta.url)));
  const maxBytes = opts.maxBytes ?? 4 * 1024 * 1024;
  const bodyTimeoutMs = opts.bodyTimeoutMs ?? 15000;
  const maxConcurrent = opts.maxConcurrent ?? 16;
  const perMinute = opts.perMinute ?? 300;
  const maxGroups = opts.maxGroups ?? 2000;
  const now = opts.now ?? Date.now;
  const hits = new Map();
  const failures = new Map();
  const locks = new Map();
  let groups = null;
  let groupList;
  let pending = 0;

  const limited = (ip) => {
    const t = now();
    if (hits.size > 5000) for (const [k, h] of hits) if (h.reset < t) hits.delete(k);
    let h = hits.get(ip);
    if (!h || h.reset <= t) { h = { n: 0, reset: t + 60000 }; hits.set(ip, h); }
    return ++h.n > perMinute;
  };

  const file = (id) => join(dir, id + '.json');
  const load = async (id) => {
    try {
      const rec = JSON.parse(await readFile(file(id), 'utf8'));
      if (!isObj(rec) || !isObj(rec.backup) || !str(rec.tokenHash) || !/^[0-9a-f]{64}$/.test(rec.tokenHash)) throw new Error('invalid stored group');
      return rec;
    } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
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
  const authorize = (id, rec, token, code) => locked('auth:' + id, async () => {
    const t = now(), attempt = failures.get(id);
    if (failures.size > 5000) for (const [key, f] of failures) if (f.reset <= t) failures.delete(key);
    if (attempt && attempt.reset > t && attempt.n >= 5) throw new HttpError(429, 'code attempts exceeded');
    const valid = tokenOk(rec, token) && str(code) && CODE.test(code) && str(rec.codeSalt) && str(rec.codeHash)
      && /^[0-9a-f]{64}$/.test(rec.codeHash)
      && timingSafeEqual(await hashCode(code, rec.codeSalt, 32), Buffer.from(rec.codeHash, 'hex'));
    if (!valid) {
      const f = attempt && attempt.reset > t ? attempt : { n: 0, reset: t + 60000 };
      f.n++; failures.set(id, f);
      throw new HttpError(403, 'wrong group code');
    }
  });
  const receipt = (rec) => ({ count: rec.backup.log.length, head: headOf(rec.backup.log), review: rec.reviewHead ?? null });
  const copy = (rec) => ({ backup: rec.backup, ...receipt(rec) });

  const get = async (id, url, req) => {
    const rec = await load(id);
    if (!rec) throw new HttpError(404, 'no such group');
    // new clients send the token as a Bearer header; older installed clients still use ?token=
    const auth = req.headers.authorization;
    const token = auth === undefined ? url.searchParams.get('token') : /^Bearer ([A-Za-z0-9_-]+)$/i.exec(auth)?.[1];
    await authorize(id, rec, token, req.headers['x-group-code']);
    const c = copy(rec);
    return url.searchParams.get('have') === c.head ? receipt(rec) : c;
  };

  const put = async (id, req) => {
    let body;
    try { body = JSON.parse((await readBody(req, maxBytes, bodyTimeoutMs)).toString('utf8')); } catch (e) { throw e instanceof HttpError ? e : new HttpError(400, 'bad json'); }
    if (!isObj(body) || !str(body.token) || !TOKEN.test(body.token)) throw new HttpError(400, 'bad token');
    if (body.review !== undefined && typeof body.review !== 'boolean') throw new HttpError(400, 'bad review flag');
    return locked(id, async () => {
      const rec = await load(id);
      // Check existing credentials before spending time validating an uploaded ledger.
      if (rec) await authorize(id, rec, body.token, body.code);
      if (!verifyBackup(body.backup)) throw new HttpError(422, 'books do not verify');
      const backup = { group: body.backup.group, log: body.backup.log };
      if (!rec) {
        groupList ??= readdir(dir).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
        const files = await groupList;
        groups ??= new Set(files.filter((f) => f.endsWith('.json')));
        if (groups.size >= maxGroups) throw new HttpError(507, 'server full');
        if (!str(body.code) || !CODE.test(body.code)) throw new HttpError(400, 'group code needs 4 to 6 digits');
        const codeSalt = randomBytes(16).toString('hex');
        // Reserve capacity before the asynchronous write; release it on failure.
        groups.add(id + '.json');
        try { await save(id, { tokenHash: sha(body.token), codeSalt, codeHash: (await hashCode(body.code, codeSalt, 32)).toString('hex'), backup, updated: new Date(now()).toISOString() }); }
        catch (e) { groups.delete(id + '.json'); throw e; }
        return { count: backup.log.length, head: headOf(backup.log), review: null };
      }
      const { lang: _a, phones: _pa, bankDue: _ba, leaders: _la, upi: _ua, quorum: _qa, ...oldGroup } = rec.backup.group;
      const { lang: _b, phones: _pb, bankDue: _bb, leaders: _lb, upi: _ub, quorum: _qb, ...newGroup } = backup.group;
      if (canonical(oldGroup) !== canonical(newGroup)) throw new HttpError(422, 'group setup changed');
      const old = rec.backup.log;
      const grows = backup.log.length >= old.length && (old.length === 0 || backup.log[old.length - 1].hash === headOf(old));
      if (!grows) throw new HttpError(409, 'pull first', copy(rec));
      const next = { ...rec, backup, updated: new Date(now()).toISOString(), reviewHead: body.review ? headOf(backup.log) : rec.reviewHead ?? null };
      await save(id, next);
      return receipt(next);
    });
  };

  return async function handle(req, res, path) {
    if (!path.startsWith('/api/sync/')) return false;
    if (path === '/api/sync/status' && req.method === 'GET') { send(res, 200, { sync: true, protocol: 2 }); return true; }
    const id = path.slice('/api/sync/'.length);
    let admitted = false;
    try {
      if (!ID.test(id)) throw new HttpError(404, 'not found');
      if (limited(req.socket.remoteAddress ?? '?')) throw new HttpError(429, 'too many requests');
      if (pending >= maxConcurrent) throw new HttpError(503, 'sync busy');
      pending++; admitted = true;
      if (req.method === 'GET') send(res, 200, await get(id, new URL(req.url, 'http://x'), req));
      else if (req.method === 'PUT') send(res, 200, await put(id, req));
      else throw new HttpError(405, 'method');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (!res.headersSent && !res.destroyed) send(res, status, e instanceof HttpError ? { error: e.message, ...e.body } : { error: 'server error' });
      else if (!res.destroyed) res.destroy();
    } finally {
      if (admitted) {
        const release = () => { pending--; res.off('finish', release); res.off('close', release); };
        if (res.writableFinished || res.destroyed) release();
        else { res.once('finish', release); res.once('close', release); }
      }
    }
    return true;
  };
}
