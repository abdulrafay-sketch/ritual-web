/* Ritual — app server with the app's own SQLite database.
   Start: bun server.js
   Optional: RITUAL_PORT (default 5173), RITUAL_DB (default data/ritual.sqlite). */
import { Database } from 'bun:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';

const APP_DIR = import.meta.dir;
const PORT = Number(process.env.RITUAL_PORT || 5173);
const OWNER_NAME = String(process.env.RITUAL_OWNER || '').trim().toLowerCase();
const DB_FILE = process.env.RITUAL_DB ? resolve(process.env.RITUAL_DB) : join(APP_DIR, 'data', 'ritual.sqlite');
const SESSION_DAYS = 30;
const MAX_BODY = 2 * 1024 * 1024;

mkdirSync(dirname(DB_FILE), { recursive: true });
const db = new Database(DB_FILE, { create: true });
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 3000;');
db.exec(readFileSync(join(APP_DIR, 'db', 'schema.sql'), 'utf8'));
// Small in-place upgrade for databases created before the extras column existed.
const profileColumns = db.query('pragma table_info(profiles)').all().map((c) => c.name);
if (!profileColumns.includes('extras')) {
  db.exec("alter table profiles add column extras text not null default '{}'");
}

/* ---------- Queries ---------- */
const q = {
  userByName: db.query('select id, username, salt, proof_hash from users where username = ?'),
  insertUser: db.query('insert or ignore into users (username, salt, proof_hash, created_at) values (?, ?, ?, ?)'),
  insertSession: db.query('insert into sessions (token_hash, user_id, created_at, expires_at) values (?, ?, ?, ?)'),
  sessionByHash: db.query('select s.token_hash, s.expires_at, u.id as user_id, u.username from sessions s join users u on u.id = s.user_id where s.token_hash = ?'),
  deleteSession: db.query('delete from sessions where token_hash = ?'),
  pruneSessions: db.query('delete from sessions where expires_at <= ?'),
  deleteUser: db.query('delete from users where id = ?'),
  firstUser: db.query('select id, username from users order by id asc limit 1'),
  adminUsers: db.query(`select u.id, u.username, u.created_at, p.name, p.updated_at,
    (select count(*) from habits h where h.user_id = u.id) as habits,
    (select count(*) from checkins c where c.user_id = u.id) as checkins,
    (select count(*) from sessions s where s.user_id = u.id and s.expires_at > ?) as sessions
    from users u left join profiles p on p.user_id = u.id order by u.id asc`),

  profile: db.query('select * from profiles where user_id = ?'),
  upsertProfile: db.query(`insert into profiles (user_id, username, name, settings, profile, game, automations, alarms, extras, created_at, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(user_id) do update set
      username = excluded.username, name = excluded.name, settings = excluded.settings,
      profile = excluded.profile, game = excluded.game, automations = excluded.automations,
      alarms = excluded.alarms, extras = excluded.extras, updated_at = excluded.updated_at`),

  habits: db.query('select id, name, emoji, color, target, created_on, sort_order from habits where user_id = ? order by sort_order asc, id asc'),
  habitIds: db.query('select id from habits where user_id = ?'),
  upsertHabit: db.query(`insert into habits (user_id, id, name, emoji, color, target, created_on, sort_order, updated_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?)
    on conflict(user_id, id) do update set
      name = excluded.name, emoji = excluded.emoji, color = excluded.color, target = excluded.target,
      created_on = excluded.created_on, sort_order = excluded.sort_order, updated_at = excluded.updated_at`),
  deleteHabit: db.query('delete from habits where user_id = ? and id = ?'),

  checkinPairs: db.query('select habit_id, date from checkins where user_id = ?'),
  insertCheckin: db.query('insert or ignore into checkins (user_id, habit_id, date, created_at) values (?, ?, ?, ?)'),
  deleteCheckin: db.query('delete from checkins where user_id = ? and habit_id = ? and date = ?')
};

q.pruneSessions.run(new Date().toISOString());

/* ---------- Helpers ---------- */
function httpError(status, code) {
  const err = new Error(code);
  err.status = status;
  err.code = code;
  return err;
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}
function cleanText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}
function pad2(n) { return String(n).padStart(2, '0'); }
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
async function readJson(req) {
  const length = Number(req.headers.get('content-length') || 0);
  if (length > MAX_BODY) throw httpError(413, 'too_large');
  const text = await req.text();
  if (text.length > MAX_BODY) throw httpError(413, 'too_large');
  if (!text) return {};
  let value;
  try { value = JSON.parse(text); } catch (err) { throw httpError(400, 'bad_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'bad_json');
  return value;
}

/* ---------- Owner check ---------- */
/* The owner is RITUAL_OWNER if set, otherwise the first account in the database. */
function ownerUsername() {
  if (OWNER_NAME) return OWNER_NAME;
  const first = q.firstUser.get();
  return first ? first.username : '';
}
function isOwner(user) {
  const owner = ownerUsername();
  return Boolean(owner && user && user.username === owner);
}

/* ---------- Auth (per-account sessions) ---------- */
const authFails = new Map();

function tooManyAuthFails(key) {
  const now = Date.now();
  const entry = authFails.get(key);
  if (!entry || now - entry.first > 10 * 60 * 1000) { authFails.delete(key); return false; }
  return entry.count >= 25;
}
function noteAuthFail(key) {
  const now = Date.now();
  const entry = authFails.get(key);
  if (!entry || now - entry.first > 10 * 60 * 1000) authFails.set(key, { first: now, count: 1 });
  else entry.count += 1;
}
function newSession(uid) {
  const token = randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000);
  q.insertSession.run(hashToken(token), uid, now.toISOString(), expires.toISOString());
  return { token, expiresAt: expires.toISOString() };
}
function authUser(req) {
  const header = req.headers.get('authorization') || '';
  const match = /^Bearer ([a-f0-9]{64})$/.exec(header);
  if (!match) return null;
  const row = q.sessionByHash.get(hashToken(match[1]));
  if (!row) return null;
  if (row.expires_at <= new Date().toISOString()) {
    q.deleteSession.run(row.token_hash);
    return null;
  }
  return { id: row.user_id, username: row.username };
}

async function handleChallenge(req) {
  const body = await readJson(req);
  const username = cleanText(body.username, 20).toLowerCase();
  if (!/^[a-z0-9._-]{3,20}$/.test(username) || username === 'demo') return json({ exists: false });
  const user = q.userByName.get(username);
  return json(user ? { exists: true, salt: user.salt } : { exists: false });
}

async function handleAuth(req, clientKey) {
  if (tooManyAuthFails(clientKey)) throw httpError(429, 'too_many_tries');
  const body = await readJson(req);
  const username = cleanText(body.username, 20).toLowerCase();
  const salt = String(body.salt || '').trim();
  const proof = String(body.proof || '').trim();
  if (!/^[a-z0-9._-]{3,20}$/.test(username) || username === 'demo') throw httpError(400, 'bad_username');
  if (!/^[0-9a-f]{16,64}$/.test(salt) || !/^[0-9a-f]{64}$/.test(proof)) throw httpError(400, 'bad_credentials');

  let user = q.userByName.get(username);
  let created = false;
  if (!user) {
    const proofHash = await Bun.password.hash(proof, { algorithm: 'argon2id' });
    const info = q.insertUser.run(username, salt, proofHash, new Date().toISOString());
    created = info.changes === 1;
    user = q.userByName.get(username);
  }
  if (!created) {
    const ok = Boolean(user) && user.salt === salt && await Bun.password.verify(proof, user.proof_hash).catch(() => false);
    if (!ok) {
      noteAuthFail(clientKey);
      throw httpError(401, 'bad_credentials');
    }
  }
  authFails.delete(clientKey);
  q.pruneSessions.run(new Date().toISOString());
  const session = newSession(user.id);
  return json({ ok: true, created, token: session.token, expiresAt: session.expiresAt, username: user.username, owner: isOwner(user) });
}

/* ---------- Account data (read / write / delete) ---------- */
function parseJson(text, fallback) {
  try { return JSON.parse(text); } catch (err) { return fallback; }
}
function readAccount(uid) {
  const prof = q.profile.get(uid);
  if (!prof) return { record: null };
  const habitRows = q.habits.all(uid);
  const checkins = {};
  habitRows.forEach((h) => { checkins[h.id] = {}; });
  q.checkinPairs.all(uid).forEach((r) => {
    if (checkins[r.habit_id]) checkins[r.habit_id][r.date] = true;
  });
  return {
    updatedAt: prof.updated_at,
    record: {
      name: prof.name,
      settings: parseJson(prof.settings, {}),
      profile: parseJson(prof.profile, {}),
      game: parseJson(prof.game, {}),
      automations: parseJson(prof.automations, []),
      alarms: parseJson(prof.alarms, []),
      extra: parseJson(prof.extras, {}),
      habits: habitRows.map((h) => ({
        id: h.id, name: h.name, emoji: h.emoji, color: h.color, target: Number(h.target) || 7,
        createdAt: h.created_on, order: Number(h.sort_order) || 0
      })),
      checkins
    }
  };
}
function cleanRecord(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const json = (value, fallback, max) => {
    const s = JSON.stringify(value && typeof value === 'object' ? value : fallback);
    if (s.length > max) throw httpError(413, 'too_large');
    return s;
  };
  const habits = [];
  const ids = new Set();
  const rawHabits = Array.isArray(src.habits) ? src.habits.slice(0, 200) : [];
  rawHabits.forEach((h, i) => {
    if (!h || typeof h !== 'object') return;
    const id = String(h.id || '');
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || ids.has(id)) return;
    ids.add(id);
    habits.push({
      id,
      name: cleanText(h.name, 40) || 'Untitled habit',
      emoji: cleanText(h.emoji, 8) || '✨',
      color: /^#[0-9a-fA-F]{6}$/.test(String(h.color || '')) ? h.color : '#3b9ab8',
      target: Math.min(7, Math.max(1, Math.round(Number(h.target) || 7))),
      created_on: isDateKey(h.createdAt) ? h.createdAt : todayKey(),
      sort_order: Number.isFinite(Number(h.order)) ? Math.round(Number(h.order)) : i
    });
  });
  const checkins = [];
  const seen = new Set();
  const rawCheckins = src.checkins && typeof src.checkins === 'object' && !Array.isArray(src.checkins) ? src.checkins : {};
  let total = 0;
  ids.forEach((hid) => {
    const map = rawCheckins[hid];
    if (!map || typeof map !== 'object') return;
    Object.keys(map).forEach((date) => {
      if (!map[date] || !isDateKey(date)) return;
      const key = `${hid}|${date}`;
      if (seen.has(key)) return;
      seen.add(key);
      total += 1;
      if (total > 100000) throw httpError(413, 'too_large');
      checkins.push({ habit_id: hid, date });
    });
  });
  return {
    name: cleanText(src.name, 30) || 'Friend',
    settings: json(src.settings, {}, 32768),
    profile: json(src.profile, {}, 32768),
    game: json(src.game, {}, 65536),
    automations: json(src.automations, [], 32768),
    alarms: json(src.alarms, [], 32768),
    extra: json(src.extra, {}, 262144),
    habits,
    checkins
  };
}

const writeAccount = db.transaction((uid, username, rec, now) => {
  q.upsertProfile.run(uid, username, rec.name, rec.settings, rec.profile, rec.game, rec.automations, rec.alarms, rec.extra, now, now);

  const keep = new Set(rec.habits.map((h) => h.id));
  for (const row of q.habitIds.all(uid)) {
    if (!keep.has(row.id)) q.deleteHabit.run(uid, row.id); // check-ins delete by cascade
  }
  for (const h of rec.habits) {
    q.upsertHabit.run(uid, h.id, h.name, h.emoji, h.color, h.target, h.created_on, h.sort_order, now);
  }

  const cloudSet = new Set(q.checkinPairs.all(uid).map((r) => `${r.habit_id}|${r.date}`));
  const localSet = new Set();
  for (const c of rec.checkins) {
    const key = `${c.habit_id}|${c.date}`;
    localSet.add(key);
    if (!cloudSet.has(key)) q.insertCheckin.run(uid, c.habit_id, c.date, now);
  }
  for (const row of q.checkinPairs.all(uid)) {
    if (!localSet.has(`${row.habit_id}|${row.date}`)) q.deleteCheckin.run(uid, row.habit_id, row.date);
  }
  return { habits: rec.habits.length, checkins: rec.checkins.length };
});

/* ---------- Admin (owner only) ---------- */
function adminOverview() {
  const owner = ownerUsername();
  const now = new Date().toISOString();
  const users = q.adminUsers.all(now).map((r) => ({
    username: r.username,
    name: r.name || '',
    habits: Number(r.habits) || 0,
    checkins: Number(r.checkins) || 0,
    sessions: Number(r.sessions) || 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at || '',
    isOwner: r.username === owner
  }));
  return {
    engine: 'SQLite',
    owner,
    users,
    totals: {
      users: users.length,
      habits: users.reduce((n, u) => n + u.habits, 0),
      checkins: users.reduce((n, u) => n + u.checkins, 0),
      sessions: users.reduce((n, u) => n + u.sessions, 0)
    }
  };
}

/* ---------- API routes ---------- */
async function handleApi(req, path, clientKey) {
  if (path === '/api/health' && req.method === 'GET') {
    return json({ ok: true, engine: 'SQLite', version: 1 });
  }
  if (path === '/api/auth/challenge' && req.method === 'POST') return handleChallenge(req);
  if (path === '/api/auth' && req.method === 'POST') return handleAuth(req, clientKey);

  if (path === '/api/admin/overview' || path === '/api/admin/users') {
    const user = authUser(req);
    if (!user) throw httpError(401, 'unauthorized');
    if (!isOwner(user)) throw httpError(403, 'owner_only');
    if (path === '/api/admin/overview' && req.method === 'GET') return json(adminOverview());
    if (path === '/api/admin/users' && req.method === 'DELETE') {
      const body = await readJson(req);
      const username = cleanText(body.username, 20).toLowerCase();
      if (!/^[a-z0-9._-]{3,20}$/.test(username)) throw httpError(400, 'bad_username');
      if (username === ownerUsername()) throw httpError(400, 'cannot_delete_owner');
      const target = q.userByName.get(username);
      if (!target) throw httpError(404, 'not_found');
      q.deleteUser.run(target.id); // sessions, profile, habits and check-ins delete by cascade
      return json({ ok: true });
    }
    throw httpError(405, 'method_not_allowed');
  }

  if (path === '/api/account') {
    const user = authUser(req);
    if (!user) throw httpError(401, 'unauthorized');
    if (req.method === 'GET') return json({ ...readAccount(user.id), owner: isOwner(user) });
    if (req.method === 'PUT') {
      const body = await readJson(req);
      const rec = cleanRecord(body.record !== undefined ? body.record : body);
      const now = new Date().toISOString();
      const counts = writeAccount(user.id, user.username, rec, now);
      return json({ ok: true, updatedAt: now, counts, owner: isOwner(user) });
    }
    if (req.method === 'DELETE') {
      q.deleteUser.run(user.id); // sessions, profile, habits and check-ins delete by cascade
      return json({ ok: true });
    }
    throw httpError(405, 'method_not_allowed');
  }
  throw httpError(404, 'not_found');
}

/* ---------- Static app files ---------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

async function serveStatic(pathname) {
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
  if (/^\/(server\.js|package\.json|data|db)(\/|$)/i.test(pathname) || /\/\./.test(pathname)) {
    return new Response('Not found', { status: 404 });
  }
  let filePath;
  try {
    filePath = resolve(APP_DIR, `.${decodeURIComponent(pathname)}`);
  } catch (err) {
    return new Response('Not found', { status: 404 });
  }
  if (filePath !== APP_DIR && !filePath.startsWith(APP_DIR + sep)) {
    return new Response('Not found', { status: 404 });
  }
  const file = Bun.file(filePath);
  let exists = false;
  try { exists = await file.exists(); } catch (err) { exists = false; }
  if (!exists) return new Response('Not found', { status: 404 });
  const type = TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
  return new Response(file, { headers: { 'content-type': type, 'cache-control': 'no-cache' } });
}

async function route(req, server) {
  const url = new URL(req.url);
  const path = url.pathname;
  if (path === '/api' || path.startsWith('/api/')) {
    const ip = server.requestIP(req);
    return handleApi(req, path, (ip && ip.address) || 'local');
  }
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405 });
  return serveStatic(path);
}

const server = Bun.serve({
  port: PORT,
  hostname: '127.0.0.1',
  async fetch(req) {
    try {
      return await route(req, server);
    } catch (err) {
      if (err && err.status) return json({ error: err.code || 'error' }, err.status);
      console.error('Request failed.', err);
      return json({ error: 'server_error' }, 500);
    }
  }
});

console.log(`Ritual database server: http://127.0.0.1:${server.port} (SQLite: ${DB_FILE})`);
