/* Ritual — own database sync (Supabase).
   Local data stays the instant copy. Every saved change uploads to the
   database in the background, and the latest copy loads silently on enter. */

const DB_SESSION_KEY = 'ritual.db.sessions.v1';
const DB_META_KEY = 'ritual.cloud.meta.v1';
const DB_PENDING_KEY = 'ritual.db.pendingDeletes.v1';
const DB_TIMEOUT = 12000;

let dbServerUp = null;      // null = not checked yet, true = server answers, false = no server
let dbOwner = false;        // true when the signed-in account is the owner (admin access)
let dbActiveUser = '';      // username whose data is connected to the database now
let dbEntering = '';
let cloudApplying = false;
let cloudBusy = false;
let cloudAgain = false;
let cloudTimer = 0;
let cloudHideTimer = 0;
let cloudQueueSeq = 0;
let cloudState = 'off';     // off | saving | saving | saved | ready | error
let cloudMessage = '';
let cloudBound = false;
let cloudRetryOnReconnect = false;

/* ---------- Small storage helpers ---------- */
function readCloudJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}
function writeCloudJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) { /* ignore */ }
}
function dbError(status, code) {
  const err = new Error(code);
  err.status = status;
  err.code = code;
  return err;
}

/* ---------- Supabase database ---------- */
/* The publishable key is meant to be public. Never put a secret key here. */
const SUPABASE_URL = 'https://hvuveqsqaymqaklmfpdk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_tK678cnXjsRbexOP7oMRQg_NX5LwUD1';

async function supabaseRpc(name, args, timeout) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout || DB_TIMEOUT);
  try {
    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' },
        body: JSON.stringify(args || {}),
        cache: 'no-store',
        signal: ctrl.signal
      });
    } catch (err) {
      throw dbError(0, 'network');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw dbError(res.status, 'server_error');
    if (data && data.error) throw dbError(data.status || 400, data.error);
    return data;
  } finally {
    clearTimeout(timer);
  }
}
async function dbRequest(method, path, body, token) {
  const b = body || {};
  if (path === '/api/auth/challenge') return supabaseRpc('ritual_challenge', { p_username: b.username });
  if (path === '/api/auth') return supabaseRpc('ritual_auth', { p_username: b.username, p_salt: b.salt, p_proof: b.proof });
  if (method === 'GET') return supabaseRpc('ritual_get', { p_token: token });
  if (method === 'PUT') return supabaseRpc('ritual_put', { p_token: token, p_record: b.record });
  return supabaseRpc('ritual_delete', { p_token: token });
}
async function dbCheckServer() {
  try {
    const data = await supabaseRpc('ritual_health', {}, 5000);
    dbServerUp = Boolean(data && data.ok);
  } catch (err) {
    dbServerUp = false;
  }
  return dbServerUp;
}

/* ---------- Sessions (one token per local account) ---------- */
function dbSessions() {
  const all = readCloudJSON(DB_SESSION_KEY, {});
  return all && typeof all === 'object' ? all : {};
}
function dbTokenFor(username) {
  const s = dbSessions()[username];
  return s && typeof s.token === 'string' ? s.token : '';
}
function saveDbToken(username, token) {
  if (!username || !token) return;
  const all = dbSessions();
  all[username] = { token };
  writeCloudJSON(DB_SESSION_KEY, all);
}
function forgetDbToken(username) {
  if (!username) return;
  const all = dbSessions();
  if (!all[username]) return;
  delete all[username];
  writeCloudJSON(DB_SESSION_KEY, all);
}

/* ---------- Sync meta per account (timestamps) ---------- */
function dbMeta(username) {
  const all = readCloudJSON(DB_META_KEY, {}) || {};
  const m = all[username];
  return m && typeof m === 'object' ? { dirtyAt: m.dirtyAt || '', syncedAt: m.syncedAt || '' } : { dirtyAt: '', syncedAt: '' };
}
function setDbMeta(username, patch) {
  if (!username) return;
  const all = readCloudJSON(DB_META_KEY, {}) || {};
  all[username] = { ...(all[username] || { dirtyAt: '', syncedAt: '' }), ...patch };
  writeCloudJSON(DB_META_KEY, all);
}
function clearDbMeta(username) {
  if (!username) return;
  const all = readCloudJSON(DB_META_KEY, {}) || {};
  if (!all[username]) return;
  delete all[username];
  writeCloudJSON(DB_META_KEY, all);
}

/* Deletes that could not reach the server are retried later. */
function pendingDeletes() {
  const list = readCloudJSON(DB_PENDING_KEY, []);
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
}
function addPendingDelete(username) {
  const list = pendingDeletes();
  if (!list.includes(username)) list.push(username);
  writeCloudJSON(DB_PENDING_KEY, list);
}
function removePendingDelete(username) {
  writeCloudJSON(DB_PENDING_KEY, pendingDeletes().filter((x) => x !== username));
}
async function flushPendingDeletes() {
  const list = pendingDeletes();
  for (const username of list) {
    const token = dbTokenFor(username);
    if (!token) { removePendingDelete(username); continue; }
    try {
      await dbRequest('DELETE', '/api/account', null, token);
    } catch (err) {
      if (err && err.code !== 'network') { /* old token or account already gone */ }
      else continue; // still offline; try again next time
    }
    forgetDbToken(username);
    clearDbMeta(username);
    removePendingDelete(username);
  }
}

/* ---------- Status pill (subtle loading state) ---------- */
function setCloudState(state, message) {
  cloudState = state;
  cloudMessage = message || '';
  const pill = $('cloudPill');
  const text = $('cloudPillText');
  clearTimeout(cloudHideTimer);
  if (!pill || !text) return;
  if (state === 'off' || state === 'ready') {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  pill.classList.toggle('is-saving', state === 'saving');
  pill.classList.toggle('is-error', state === 'error');
  pill.title = state === 'error'
    ? `${cloudMessage || 'Database sync needs attention.'} Press to try again.`
    : state === 'saving'
      ? 'Saving to the database…'
      : 'All changes are saved in the database.';
  text.textContent = state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved to database' : 'Database sync issue';
  if (state === 'saved') {
    cloudHideTimer = setTimeout(() => {
      if (cloudState === 'saved') {
        cloudState = 'ready';
        pill.hidden = true;
      }
    }, 1800);
  }
}
function cloudErrorText(err) {
  const status = Number((err && err.status) || 0);
  const code = String((err && err.code) || '');
  if (code === 'network' || status === 0) {
    return 'The database is not reachable. Changes stay on this device and upload by themselves when it is ready.';
  }
  if (status === 401 && code === 'bad_credentials') {
    return 'This username is already in the database with a different password.';
  }
  if (status === 401) return 'The database did not accept this session. Your data syncs again automatically.';
  if (status === 429 || code === 'too_many_tries') return 'Too many tries. Wait a few minutes and try again.';
  if (status === 413 || code === 'too_large') return 'This account has too much data to save in one request.';
  return 'The database could not finish this change. Try again.';
}
function clearCloudError() {
  const el = $('cloudError');
  if (el) { el.hidden = true; el.textContent = ''; }
}
function showCloudError(message) {
  const el = $('cloudError');
  if (el) { el.textContent = message; el.hidden = false; }
}

/* ---------- Owner check: show the admin link only for the owner ---------- */
function setDbOwner(value) {
  dbOwner = Boolean(value);
  ['adminNavLink', 'adminSettingsLink'].forEach((id) => {
    const el = $(id);
    if (el) el.hidden = !dbOwner;
  });
}

/* ---------- Auth against the database ---------- */
async function dbAuth(username) {
  const record = (loadAccounts() || {})[username];
  if (!record || !record.salt || !record.passwordHash) throw dbError(400, 'no_local_account');
  const data = await dbRequest('POST', '/api/auth', {
    username,
    salt: record.salt,
    proof: record.passwordHash,
    name: record.name
  });
  if (!data || !data.token) throw dbError(500, 'server_error');
  saveDbToken(username, data.token);
  setDbOwner(Boolean(data.owner));
  return data.token;
}
async function dbAuthorized(username, method, path, body) {
  let token = dbTokenFor(username);
  if (!token) token = await dbAuth(username);
  try {
    return await dbRequest(method, path, body, token);
  } catch (err) {
    if (err && err.status === 401 && err.code === 'unauthorized') {
      forgetDbToken(username);
      const fresh = await dbAuth(username);
      return await dbRequest(method, path, body, fresh);
    }
    throw err;
  }
}

/* ---------- Row mapping ---------- */
function dbHabitPayload(record) {
  return (record.habits || []).map((h, i) => ({
    id: String(h.id),
    name: String(h.name || 'Habit').slice(0, 40),
    emoji: String(h.emoji || '✨').slice(0, 8),
    color: /^#[0-9a-fA-F]{6}$/.test(String(h.color || '')) ? h.color : '#3b9ab8',
    target: clamp(Math.round(Number(h.target) || 7), 1, 7),
    createdAt: isValidDateKey(h.createdAt) ? h.createdAt : todayKey(),
    order: Number.isFinite(Number(h.order)) ? Math.round(Number(h.order)) : i
  }));
}
function dbCheckinPayload(record, habits) {
  const ids = new Set(habits.map((h) => h.id));
  const out = {};
  ids.forEach((id) => {
    const map = (record.checkins || {})[id];
    if (!map || typeof map !== 'object') return;
    const days = {};
    Object.keys(map).forEach((date) => {
      if (map[date] && isValidDateKey(date)) days[date] = true;
    });
    out[id] = days;
  });
  return out;
}

/* ---------- Read: fetch the full account from the database ---------- */
async function dbFetchAccount(username) {
  const data = await dbAuthorized(username, 'GET', '/api/account');
  if (!data || !data.record) return null;
  return { updatedAt: data.updatedAt || '', record: data.record, owner: Boolean(data.owner) };
}

/* ---------- Create / Update: push the full local account ---------- */
async function dbWriteAccount(username) {
  const record = (loadAccounts() || {})[username];
  if (!record) return false;
  const habits = dbHabitPayload(record);
  const data = await dbAuthorized(username, 'PUT', '/api/account', {
    record: {
      name: String(record.name || record.username || 'Friend').slice(0, 30),
      settings: record.settings || {},
      profile: record.profile || {},
      game: record.game || {},
      automations: record.automations || [],
      alarms: record.alarms || [],
      extra: accountExtraPayload(record),
      habits,
      checkins: dbCheckinPayload(record, habits)
    }
  });
  setDbMeta(username, { syncedAt: (data && data.updatedAt) || new Date().toISOString() });
  setDbOwner(Boolean(data && data.owner));
  return true;
}

/* ---------- Apply database data to the local account, without a page reload ---------- */
function applyCloudRecord(username, cloud) {
  const accountsNow = loadAccounts();
  const local = accountsNow[username];
  if (!local || !cloud || !cloud.record) return false;
  const src = cloud.record;
  cloudApplying = true;
  try {
    const displayName = String(src.name || local.name || username).trim().slice(0, 30) || local.name || username;
    local.name = displayName;
    local.habits = sanitizeHabits(src.habits);
    local.checkins = sanitizeCheckins(src.checkins, local.habits);
    local.settings = normalizeSettings(src.settings, displayName);
    local.profile = sanitizeProfile(src.profile);
    local.game = sanitizeGame(src.game);
    local.automations = sanitizeAutomations(src.automations, local.habits);
    local.alarms = typeof sanitizeAlarms === 'function' ? sanitizeAlarms(src.alarms) : local.alarms;
    applyAccountExtra(local, src.extra);
    accounts = accountsNow;
    saveAccounts();
    if (account && account.username === username) {
      account = local;
      view = { period: local.settings.defaultPeriod, chartType: local.settings.defaultChart, offset: 0 };
      renderAll();
      syncSettingsControls();
    }
    setDbMeta(username, { syncedAt: cloud.updatedAt || new Date().toISOString(), dirtyAt: '' });
    return true;
  } finally {
    cloudApplying = false;
  }
}

/* ---------- Sign in on a new browser from the database account ---------- */
async function cloudRemoteSignin(username, password) {
  if (!username || username === DEMO_USERNAME) return null;
  if (!/^[a-z0-9._-]{3,20}$/.test(username)) return null;
  if (typeof password !== 'string' || password.length < 6) return null;
  try {
    if (!(await dbCheckServer())) return null;
    const ch = await dbRequest('POST', '/api/auth/challenge', { username });
    if (!ch || !ch.exists || !/^[0-9a-f]{16,64}$/.test(String(ch.salt || ''))) return null;
    const proof = await hashPassword(password, ch.salt);
    const auth = await dbRequest('POST', '/api/auth', { username, salt: ch.salt, proof });
    if (!auth || !auth.token) return null;
    saveDbToken(username, auth.token);
    setDbOwner(Boolean(auth.owner));
    const res = await dbRequest('GET', '/api/account', null, auth.token);
    const cloud = res && res.record ? { updatedAt: res.updatedAt || '', record: res.record } : null;
    const now = new Date().toISOString();
    const src = cloud ? cloud.record : {};
    const displayName = String(src.name || username).trim().slice(0, 30) || username;
    const habits = sanitizeHabits(src.habits);
    const record = {
      username,
      name: displayName,
      salt: ch.salt,
      passwordHash: proof,
      createdAt: now,
      habits,
      checkins: sanitizeCheckins(src.checkins, habits),
      settings: normalizeSettings(src.settings, displayName),
      profile: sanitizeProfile(src.profile),
      game: sanitizeGame(src.game),
      automations: sanitizeAutomations(src.automations, habits),
      alarms: sanitizeAlarms(src.alarms)
    };
    applyAccountExtra(record, src.extra);
    setDbMeta(username, { syncedAt: cloud ? cloud.updatedAt : '', dirtyAt: '' });
    return record;
  } catch (err) {
    console.warn('Database sign-in skipped.', err);
    return null;
  }
}

/* ---------- Save queue ---------- */
function cloudOnLocalSave() {
  if (cloudApplying || !account) return;
  const name = account.username;
  if (!name || name === DEMO_USERNAME) return;
  const latest = loadAccounts();
  if (!latest || !latest[name]) return; // account was deleted here
  if (dbEntering === name) {
    cloudQueueSeq += 1;
    setDbMeta(name, { dirtyAt: new Date().toISOString() });
    return;
  }
  // Save to the database automatically, even if the first connection failed.
  cloudQueueSave(name);
}
function cloudQueueSave(username) {
  if (cloudApplying) return;
  const name = username || (account && account.username) || '';
  if (!name || name === DEMO_USERNAME) return;
  if (account && account.username !== name) return;
  cloudQueueSeq += 1;
  setDbMeta(name, { dirtyAt: new Date().toISOString() });
  setCloudState('saving');
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    cloudTimer = 0;
    cloudRunSave();
  }, 700);
  if (typeof renderCloudCard === 'function') renderCloudCard();
}
async function cloudRunSave() {
  if (cloudBusy) { cloudAgain = true; return; }
  if (!account || cloudApplying) return;
  const username = account.username;
  if (!username || username === DEMO_USERNAME) return;
  if (navigator.onLine === false) {
    setCloudState('error', 'You are offline. Changes stay on this device and upload when the internet returns.');
    cloudRetryOnReconnect = true;
    renderCloudCard();
    return;
  }
  const seq = cloudQueueSeq;
  cloudBusy = true;
  setCloudState('saving');
  renderCloudCard();
  try {
    if (!(await dbCheckServer())) throw dbError(0, 'network');
    await dbWriteAccount(username);
    dbActiveUser = username;
    if (seq === cloudQueueSeq) setDbMeta(username, { dirtyAt: '' });
    if (account && account.username === username) setCloudState('saved');
    else setCloudState('ready');
    cloudRetryOnReconnect = false;
    if (seq !== cloudQueueSeq && account && account.username === username) cloudAgain = true;
  } catch (err) {
    console.warn('Database save failed.', err);
    if (account && account.username === username) setCloudState('error', cloudErrorText(err));
    cloudRetryOnReconnect = true;
  } finally {
    cloudBusy = false;
    renderCloudCard();
    if (cloudAgain) {
      cloudAgain = false;
      cloudQueueSave(account ? account.username : '');
    }
  }
}

/* ---------- Enter / leave an account ---------- */
async function cloudOnEnter(username) {
  const my = username || '';
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  dbActiveUser = '';
  cloudAgain = false;
  dbEntering = '';
  clearCloudError();
  if (!my || my === DEMO_USERNAME) {
    setDbOwner(false);
    setCloudState('off');
    renderCloudCard();
    return;
  }
  if (navigator.onLine === false) {
    setCloudState('error', 'You are offline. Changes stay on this device and upload when the internet returns.');
    cloudRetryOnReconnect = true;
    renderCloudCard();
    return;
  }
  dbEntering = my;
  const seqAtStart = cloudQueueSeq;
  let pushAgain = false;
  setCloudState('saving');
  renderCloudCard();
  try {
    await flushPendingDeletes();
    if (!(await dbCheckServer())) throw dbError(0, 'network');
    if (!account || account.username !== my) return;
    const cloud = await dbFetchAccount(my);
    if (!account || account.username !== my) return;
    const meta = dbMeta(my);
    const changedMeanwhile = cloudQueueSeq !== seqAtStart;
    const localDirty = changedMeanwhile ? new Date().toISOString() : (meta.dirtyAt || '');
    const cloudIsNewer = Boolean(cloud && cloud.updatedAt)
      && cloud.updatedAt > (meta.syncedAt || '')
      && cloud.updatedAt > localDirty;
    if (cloudIsNewer) {
      applyCloudRecord(my, cloud);
      setDbOwner(Boolean(cloud.owner));
      setCloudState('saved');
      pushAgain = cloudQueueSeq !== seqAtStart;
    } else {
      // First sync for this account, or the local copy is newer: upload it.
      await dbWriteAccount(my);
      setDbMeta(my, { dirtyAt: changedMeanwhile ? new Date().toISOString() : '' });
      setCloudState('saved');
      pushAgain = changedMeanwhile;
    }
    dbActiveUser = my;
    cloudRetryOnReconnect = false;
  } catch (err) {
    console.warn('Database load failed.', err);
    if (account && account.username === my) setCloudState('error', cloudErrorText(err));
    cloudRetryOnReconnect = true;
  } finally {
    if (dbEntering === my) dbEntering = '';
    renderCloudCard();
    if (pushAgain && account && account.username === my) cloudQueueSave(my);
  }
}
function cloudLeave() {
  if (cloudTimer) {
    clearTimeout(cloudTimer);
    cloudTimer = 0;
    cloudRunSave();
  }
  dbEntering = '';
  cloudAgain = false;
  dbActiveUser = '';
  setDbOwner(false);
  setCloudState('off');
}
async function cloudDeleteAccount(username) {
  if (!username) return;
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  if (dbActiveUser === username) dbActiveUser = '';
  const token = dbTokenFor(username);
  if (!token) {
    forgetDbToken(username);
    clearDbMeta(username);
    return;
  }
  try {
    await dbRequest('DELETE', '/api/account', null, token);
    forgetDbToken(username);
    clearDbMeta(username);
    removePendingDelete(username);
  } catch (err) {
    if (err && err.code === 'network') {
      addPendingDelete(username); // delete from the database later
    } else {
      forgetDbToken(username);
      clearDbMeta(username);
      removePendingDelete(username);
    }
    console.warn('Database delete skipped.', err);
  }
}

/* ---------- Settings card + actions ---------- */
function manualCloudSync() {
  if (!account) return;
  clearCloudError();
  if (account.username === DEMO_USERNAME) { renderCloudCard(); return; }
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  if (dbActiveUser === account.username && !cloudBusy) cloudRunSave();
  else cloudOnEnter(account.username);
}
function renderCloudCard() {
  const card = $('cloudCard');
  if (!card) return;
  const status = $('cloudStatus');
  const text = $('cloudStatusText');
  const summary = $('cloudSetupSummary');
  const syncBtn = $('cloudSyncNowBtn');
  const setup = $('cloudSetup');
  const demo = Boolean(account && account.username === DEMO_USERNAME);
  const active = Boolean(account && !demo);
  if (summary) summary.textContent = dbServerUp === false ? 'Database is not reachable (click for help)' : 'How the database works';
  if (syncBtn) syncBtn.disabled = !active || cloudBusy;
  if (setup) setup.open = dbServerUp === false && active;
  if (status) {
    let label = 'Offline copy';
    let cls = 'google-status';
    if (active) {
      if (cloudState === 'saving') { label = 'Saving…'; cls += ' is-warn'; }
      else if (cloudState === 'error') { label = 'Sync issue'; cls += ' is-warn'; }
      else if (dbActiveUser === account.username) { label = 'Auto-save on'; cls += ' is-on'; }
      else if (dbServerUp === false) { label = 'Offline copy'; }
    }
    status.textContent = label;
    status.className = cls;
  }
  if (text) {
    if (!account || demo) {
      text.textContent = 'This space stays on this device. Create your own account to save it in the database automatically.';
    } else if (dbServerUp === false) {
      text.textContent = 'The database is not reachable. Your data saves in this browser and uploads by itself later.';
    } else if (cloudState === 'error') {
      text.textContent = cloudMessage || 'Database sync needs attention.';
    } else if (cloudState === 'saving') {
      text.textContent = 'Saving your latest changes to the database…';
    } else if (dbActiveUser === account.username) {
      text.textContent = 'Saved in the database automatically. This browser keeps a copy for offline use.';
    } else {
      text.textContent = 'Your data saves in the database automatically. This browser keeps a copy for offline use.';
    }
  }
}

/* ---------- Automatic retry: saves upload by themselves when the server is ready ---------- */
function cloudAutoRetry() {
  if (!account || account.username === DEMO_USERNAME) return;
  if (cloudBusy || dbEntering || cloudTimer || cloudApplying) return;
  if (navigator.onLine === false) return;
  const name = account.username;
  const meta = dbMeta(name);
  if (!cloudRetryOnReconnect && !meta.dirtyAt) return;
  if (dbActiveUser === name) cloudRunSave();
  else cloudOnEnter(name);
}

/* ---------- Init ---------- */
function initCloud() {
  if (cloudBound) return;
  cloudBound = true;
  const syncBtn = $('cloudSyncNowBtn');
  if (syncBtn) syncBtn.addEventListener('click', manualCloudSync);
  const pill = $('cloudPill');
  if (pill) pill.addEventListener('click', () => {
    if (cloudState === 'error') manualCloudSync();
    else if (typeof openSettings === 'function') openSettings('set-data');
  });
  window.addEventListener('online', () => {
    if (!account || account.username === DEMO_USERNAME) return;
    const meta = dbMeta(account.username);
    if (cloudRetryOnReconnect || meta.dirtyAt) cloudOnEnter(account.username);
  });
  setInterval(cloudAutoRetry, 15000);
  window.addEventListener('offline', () => {
    if (!account || account.username === DEMO_USERNAME) return;
    setCloudState('error', 'You are offline. Changes stay on this device and upload when the internet returns.');
    cloudRetryOnReconnect = true;
    renderCloudCard();
  });
  const flush = () => {
    if (cloudTimer) {
      clearTimeout(cloudTimer);
      cloudTimer = 0;
      cloudRunSave();
    }
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  setDbOwner(false);
  setCloudState('off');
  renderCloudCard();
  dbCheckServer().then(() => {
    renderCloudCard();
    if (dbServerUp) flushPendingDeletes().catch(() => {});
  });
}
