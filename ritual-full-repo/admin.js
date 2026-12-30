/* Ritual — Admin page (owner only). All data comes from owner-checked API routes. */

const ADM_SESSIONS_KEY = 'ritual.db.sessions.v1';
let admOwner = null; // { username, token }

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function readSessions() {
  try {
    const raw = localStorage.getItem(ADM_SESSIONS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch (err) {
    return {};
  }
}
function saveSession(username, token) {
  const all = readSessions();
  all[username] = { token };
  try { localStorage.setItem(ADM_SESSIONS_KEY, JSON.stringify(all)); } catch (err) { /* ignore */ }
}
function forgetSession(username) {
  const all = readSessions();
  delete all[username];
  try { localStorage.setItem(ADM_SESSIONS_KEY, JSON.stringify(all)); } catch (err) { /* ignore */ }
}

async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function api(method, path, body, token) {
  const headers = {};
  if (body !== undefined && body !== null) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
  } catch (err) {
    const e = new Error('network');
    e.status = 0;
    throw e;
  }
  let data = null;
  try { data = await res.json(); } catch (err) { data = null; }
  if (!res.ok) {
    const e = new Error((data && data.error) || 'server_error');
    e.status = res.status;
    throw e;
  }
  return data;
}

/* ---------- Small UI helpers ---------- */
function gateError(message) {
  const el = $('admError');
  if (!el) return;
  el.textContent = message || '';
  el.hidden = !message;
}
function gateNote(message) {
  const el = $('admGateNote');
  if (!el) return;
  el.textContent = message || '';
  el.hidden = !message;
}
function panelNote(message) {
  const el = $('admNote');
  if (el) el.textContent = message;
}
function setBusy(busy) {
  const btn = $('admSubmit');
  if (btn) btn.disabled = busy;
}
function fmtDay(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function fmtWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function showGate() {
  $('admPanel').hidden = true;
  $('admGate').hidden = false;
  $('admSignOut').hidden = true;
  $('admPass').value = '';
}

function showPanel(data) {
  $('admGate').hidden = true;
  $('admPanel').hidden = false;
  $('admSignOut').hidden = false;
  gateError('');
  gateNote('');
  panelNote('Delete removes the account and its rows from the database. A local copy in a browser can upload again if that person signs in on this app.');
  renderOverview(data);
}

function renderOverview(data) {
  const owner = admOwner ? admOwner.username : (data && data.owner) || '';
  const users = Array.isArray(data && data.users) ? data.users : [];
  const totals = (data && data.totals) || {};
  $('admOwnerLine').textContent = `Signed in as the owner @${owner}. The database is ${(data && data.engine) || 'SQLite'}.`;
  $('admStats').innerHTML = `
    <div class="adm-stat"><strong>${esc(totals.users || 0)}</strong><span>Accounts</span></div>
    <div class="adm-stat"><strong>${esc(totals.habits || 0)}</strong><span>Habits</span></div>
    <div class="adm-stat"><strong>${esc(totals.checkins || 0)}</strong><span>Check-ins</span></div>
    <div class="adm-stat"><strong>${esc(totals.sessions || 0)}</strong><span>Active sessions</span></div>`;
  $('admUpdatedAt').textContent = `Updated ${fmtWhen(new Date().toISOString())}`;
  const rows = users.map((u, i) => {
    const isOwner = Boolean(u.isOwner);
    return `
      <tr>
        <td class="adm-mono">${i + 1}</td>
        <td><span class="adm-user">@${esc(u.username)}${isOwner ? '<span class="adm-badge">OWNER</span>' : ''}</span></td>
        <td>${esc(u.name || '—')}</td>
        <td class="adm-mono">${esc(u.habits)}</td>
        <td class="adm-mono">${esc(u.checkins)}</td>
        <td class="adm-mono">${esc(u.sessions)}</td>
        <td>${esc(fmtDay(u.createdAt))}</td>
        <td>${esc(fmtWhen(u.updatedAt))}</td>
        <td>${isOwner
          ? '<span class="adm-note" style="margin:0">Protected</span>'
          : `<button class="adm-btn adm-danger adm-small" type="button" data-del="${esc(u.username)}">Delete</button>`}</td>
      </tr>`;
  }).join('');
  $('admUsers').innerHTML = rows || '<tr><td class="adm-empty" colspan="9">No accounts in the database yet.</td></tr>';
}

async function loadOverview() {
  if (!admOwner) return;
  try {
    const data = await api('GET', '/api/admin/overview', null, admOwner.token);
    renderOverview(data);
  } catch (err) {
    if (err && (err.status === 401 || err.status === 403)) {
      forgetSession(admOwner.username);
      admOwner = null;
      showGate();
      gateNote('The owner session ended. Sign in again to open the admin panel.');
    } else if (err && err.status === 0) {
      panelNote('The database server is not reachable. Start it with "bun server.js", then press Refresh.');
    } else {
      panelNote('The admin overview could not load. Press Refresh to try again.');
    }
  }
}

/* ---------- Existing owner session on this browser ---------- */
async function findOwnerSession() {
  const all = readSessions();
  let networkFailed = false;
  for (const key of Object.keys(all)) {
    const token = all[key] && typeof all[key].token === 'string' ? all[key].token : '';
    if (!token) continue;
    try {
      const data = await api('GET', '/api/admin/overview', null, token);
      admOwner = { username: (data && data.owner) || key, token };
      return data;
    } catch (err) {
      if (err && err.status === 0) { networkFailed = true; break; }
      // 401 or 403 for this token: try the next one.
    }
  }
  if (networkFailed) gateNote('The database server is not reachable. Start it with "bun server.js", then reload this page.');
  return null;
}

/* ---------- Gate: owner sign in ---------- */
async function handleGateSubmit(event) {
  event.preventDefault();
  gateError('');
  gateNote('');
  const username = $('admUser').value.trim().toLowerCase();
  const password = $('admPass').value;
  if (!username || !password) {
    gateError('Enter the owner username and password.');
    return;
  }
  setBusy(true);
  try {
    const ch = await api('POST', '/api/auth/challenge', { username });
    if (!ch || !ch.exists || !ch.salt) {
      gateError('No account with that username exists in the database.');
      return;
    }
    const proof = await hashPassword(password, ch.salt);
    const auth = await api('POST', '/api/auth', { username, salt: ch.salt, proof });
    if (!auth || !auth.token) {
      gateError('The owner sign-in did not finish. Try again.');
      return;
    }
    if (!auth.owner) {
      gateError('This account is not the owner. Only the owner can open the admin panel.');
      return;
    }
    saveSession(auth.username || username, auth.token);
    admOwner = { username: auth.username || username, token: auth.token };
    $('admPass').value = '';
    try {
      const data = await api('GET', '/api/admin/overview', null, auth.token);
      showPanel(data);
    } catch (err) {
      showPanel({ owner: admOwner.username, users: [], totals: {}, engine: 'SQLite' });
      await loadOverview();
    }
  } catch (err) {
    if (err && err.status === 0) gateError('The database server is not reachable. Start it with "bun server.js", then try again.');
    else if (err && err.status === 429) gateError('Too many tries. Wait a few minutes and try again.');
    else if (err && err.status === 401) gateError('That username and password do not match.');
    else if (err && err.status === 403) gateError('This account is not the owner. Only the owner can open the admin panel.');
    else if (err && err.message === 'NO_CRYPTO') gateError('This browser cannot check passwords on this page. Open the site with HTTPS and try again.');
    else gateError('The owner sign-in did not finish. Try again.');
  } finally {
    setBusy(false);
  }
}

/* ---------- Delete a non-owner account from the database ---------- */
async function deleteUser(username) {
  if (!admOwner || !username) return;
  const ok = window.confirm(`Delete @${username} from the database? This removes the account, its habits, check-ins, and sessions. This cannot be undone.`);
  if (!ok) return;
  try {
    await api('DELETE', '/api/admin/users', { username }, admOwner.token);
    forgetSession(username);
    panelNote(`Deleted @${username} from the database.`);
    await loadOverview();
  } catch (err) {
    if (err && (err.status === 401 || err.status === 403)) {
      forgetSession(admOwner.username);
      admOwner = null;
      showGate();
      gateNote('The owner session ended. Sign in again to open the admin panel.');
    } else if (err && err.status === 0) {
      panelNote('The database server is not reachable. Start it with "bun server.js", then try again.');
    } else if (err && err.message === 'cannot_delete_owner') {
      panelNote('The owner account cannot be deleted here.');
    } else if (err && err.status === 404) {
      panelNote(`@${username} is already gone from the database.`);
      await loadOverview();
    } else {
      panelNote(`@${username} could not be deleted. Try again.`);
    }
  }
}

function signOutAdmin() {
  if (admOwner) forgetSession(admOwner.username);
  admOwner = null;
  showGate();
  gateNote('Signed out of the admin panel.');
}

function initClock() {
  const el = $('admClock');
  if (!el) return;
  const paint = () => {
    const d = new Date();
    el.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  paint();
  setInterval(paint, 30000);
}

async function initAdmin() {
  initClock();
  $('admForm').addEventListener('submit', handleGateSubmit);
  $('admRefresh').addEventListener('click', async () => {
    panelNote('Loading the latest database overview…');
    await loadOverview();
  });
  $('admSignOut').addEventListener('click', signOutAdmin);
  $('admUsers').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-del]');
    if (btn) deleteUser(btn.dataset.del);
  });
  const data = await findOwnerSession();
  if (data) showPanel(data);
  else showGate();
}

initAdmin();
