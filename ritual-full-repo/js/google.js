/* Ritual — Google Drive backup (Google Identity Services + Drive API v3) */

const GOOGLE_CLIENT_KEY = 'ritual.google.clientId.v1';
const GOOGLE_DRIVE_FOLDER = 'Ritual Backups';
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';
const GOOGLE_G_HTML = '<svg class="google-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.48-4.91 2.36-8.16 2.36-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

let googleTokenClient = null;
let googleTokenClientId = '';
let googleTokenResolve = null;
let googleBusy = false;
let googleGisPromise = null;

/* ---------- Client ID (saved once per browser) ---------- */
function getGoogleClientId() {
  try { return String(localStorage.getItem(GOOGLE_CLIENT_KEY) || '').trim(); } catch (err) { return ''; }
}
function isValidGoogleClientId(id) {
  return /^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(String(id || '').trim());
}
function saveGoogleClientId() {
  if (!account || googleBusy) return;
  clearGoogleError();
  const input = $('googleClientId');
  const id = input ? input.value.trim() : '';
  if (!isValidGoogleClientId(id)) {
    showGoogleError('That does not look like a Google Client ID. It ends with .apps.googleusercontent.com.');
    if (input) input.focus();
    return;
  }
  try {
    localStorage.setItem(GOOGLE_CLIENT_KEY, id);
  } catch (err) {
    showGoogleError('This browser could not save the Client ID. Check that site data is allowed.');
    return;
  }
  const setup = $('googleSetup');
  if (setup) setup.open = false;
  syncSettingsControls();
  preloadGoogleScript();
  if (typeof renderAuthGoogle === 'function') renderAuthGoogle();
  toast('Google Client ID saved. You can now sign in with Google.', 'check');
}

/* ---------- Google script + token ---------- */
function googleScriptReady() {
  return Boolean(window.google && google.accounts && google.accounts.oauth2);
}
function loadGoogleScript() {
  if (googleScriptReady()) return Promise.resolve();
  if (googleGisPromise) return googleGisPromise;
  googleGisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.ritualGis = '1';
    let settled = false;
    const timer = setTimeout(() => finish(new Error('GIS_TIMEOUT')), 12000);
    function finish(err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        googleGisPromise = null;
        script.remove();
        reject(err);
      } else {
        resolve();
      }
    }
    script.onload = () => {
      if (googleScriptReady()) finish();
      else finish(new Error('GIS_UNAVAILABLE'));
    };
    script.onerror = () => finish(new Error('GIS_LOAD_FAILED'));
    document.head.appendChild(script);
  });
  return googleGisPromise;
}
function preloadGoogleScript() {
  if (!isValidGoogleClientId(getGoogleClientId())) return;
  if (navigator.onLine === false) return;
  loadGoogleScript().catch(() => {});
}
function requestGoogleToken(clientId) {
  return new Promise((resolve, reject) => {
    if (!googleScriptReady()) { reject(new Error('GIS_UNAVAILABLE')); return; }
    if (googleTokenResolve) {
      const old = googleTokenResolve;
      googleTokenResolve = null;
      old({ error: 'cancelled' });
    }
    if (!googleTokenClient || googleTokenClientId !== clientId) {
      googleTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_SCOPE,
        callback: (resp) => {
          const done = googleTokenResolve;
          googleTokenResolve = null;
          if (done) done(resp || { error: 'empty_response' });
        },
        error_callback: (err) => {
          const done = googleTokenResolve;
          googleTokenResolve = null;
          if (done) done({ error: (err && err.type) || 'popup_closed', error_description: (err && err.message) || '' });
        }
      });
      googleTokenClientId = clientId;
    }
    googleTokenResolve = resolve;
    try {
      googleTokenClient.requestAccessToken();
    } catch (err) {
      googleTokenResolve = null;
      reject(err);
    }
  });
}
function googleTokenError(resp) {
  const code = resp && resp.error;
  if (code === 'access_denied') return 'You cancelled Google sign-in. Nothing changed.';
  if (code === 'popup_closed') return 'The Google sign-in window closed before it finished.';
  if (code === 'popup_failed_to_open') return 'The Google sign-in window could not open. Allow pop-ups for this site and try again.';
  if (code === 'cancelled') return 'A new sign-in started before the first one finished.';
  return 'Google sign-in did not finish. Try again.';
}

/* ---------- Account state helpers ---------- */
function sanitizeGoogleAccount(raw) {
  if (!raw || typeof raw !== 'object' || !raw.connected) return null;
  const cleanId = (v) => String(v || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160);
  const link = String(raw.fileLink || '');
  return {
    connected: true,
    email: String(raw.email || '').slice(0, 120),
    name: String(raw.name || '').slice(0, 120),
    picture: String(raw.picture || '').slice(0, 500),
    folderId: cleanId(raw.folderId),
    fileId: cleanId(raw.fileId),
    fileLink: /^https:\/\/drive\.google\.com\//.test(link) ? link : '',
    lastBackupAt: raw.lastBackupAt && !Number.isNaN(new Date(raw.lastBackupAt).getTime()) ? raw.lastBackupAt : null,
    accessToken: String(raw.accessToken || ''),
    tokenExpiresAt: Number(raw.tokenExpiresAt) || 0,
    needsAuth: Boolean(raw.needsAuth),
    connectedAt: raw.connectedAt || null
  };
}
function googleIsConnected() {
  return Boolean(account && account.google && account.google.connected);
}
function driveReady() {
  if (!googleIsConnected()) return false;
  const g = account.google;
  return Boolean(!g.needsAuth && g.accessToken && g.tokenExpiresAt > Date.now() + 15000);
}
function driveTimeLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'just now';
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? formatTime(d)
    : `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}, ${formatTime(d)}`;
}
function driveStatusLabel() {
  if (!googleIsConnected()) return 'Auto-backup on';
  const g = account.google;
  if (!g.lastBackupAt) return 'Drive backup on';
  const diff = Date.now() - new Date(g.lastBackupAt).getTime();
  if (diff < 20000) return 'Saved to Drive just now';
  if (diff < 3600000) return `Saved to Drive ${Math.max(1, Math.floor(diff / 60000))}m ago`;
  return `Saved to Drive at ${driveTimeLabel(g.lastBackupAt)}`;
}

/* ---------- Google card UI ---------- */
function clearGoogleError() {
  const el = $('googleError');
  if (el) { el.hidden = true; el.textContent = ''; }
}
function showGoogleError(message) {
  const el = $('googleError');
  if (el) { el.textContent = message; el.hidden = false; }
}
function renderGoogleCard() {
  if (!account) return;
  const setup = $('googleSetup');
  if (!setup) return;
  const originEl = $('googleOriginText');
  if (originEl) originEl.textContent = location.origin;
  const clientId = getGoogleClientId();
  const connected = googleIsConnected();
  const ready = driveReady();
  const status = $('googleStatus');
  const connectRow = $('googleConnectRow');
  const connectedBox = $('googleConnected');
  const input = $('googleClientId');
  if (input && document.activeElement !== input) input.value = clientId;
  if (input) input.disabled = googleBusy;
  $('googleClientSummary').textContent = clientId ? 'Google Client ID saved (click to change)' : 'Add your Google Client ID';
  if (!clientId) setup.open = true;
  setup.hidden = connected;
  connectRow.hidden = connected;
  connectedBox.hidden = !connected;

  const signInBtn = $('googleSignInBtn');
  signInBtn.disabled = googleBusy || !isValidGoogleClientId(clientId);
  signInBtn.innerHTML = googleBusy ? 'Connecting to Google…' : `${GOOGLE_G_HTML}Sign in with Google`;
  $('saveGoogleClientBtn').disabled = googleBusy;

  if (connected) {
    const g = account.google;
    status.textContent = ready ? 'Connected' : 'Sign in again';
    status.className = `google-status ${ready ? 'is-on' : 'is-warn'}`;
    $('googleAccountText').textContent = `Connected as ${g.email || 'your Google account'}`;
    $('googleLastBackup').textContent = g.lastBackupAt
      ? `Latest Drive backup: ${driveTimeLabel(g.lastBackupAt)}`
      : (ready ? 'No Drive backup yet. It uploads on your next change, or tap Back up now.' : 'Google sign-in expired. Sign in again to keep uploading to Drive.');
    $('googleBackupNowBtn').hidden = !ready;
    $('googleBackupNowBtn').disabled = googleBusy;
    const reconnectBtn = $('googleReconnectBtn');
    reconnectBtn.hidden = ready;
    reconnectBtn.disabled = googleBusy;
    reconnectBtn.innerHTML = googleBusy ? 'Connecting to Google…' : `${GOOGLE_G_HTML}Sign in again`;
    $('googleDisconnectBtn').disabled = googleBusy;
    const folderLink = $('googleOpenFolder');
    folderLink.hidden = !g.folderId;
    if (g.folderId) folderLink.href = `https://drive.google.com/drive/folders/${encodeURIComponent(g.folderId)}`;
  } else {
    status.textContent = 'Not connected';
    status.className = 'google-status';
  }
}

/* ---------- Connect / disconnect ---------- */
async function connectGoogleDrive() {
  if (!account || googleBusy) return;
  clearGoogleError();
  const clientId = getGoogleClientId();
  if (!isValidGoogleClientId(clientId)) {
    showGoogleError('Add a valid Google Client ID first.');
    if ($('googleSetup')) $('googleSetup').open = true;
    return;
  }
  if (navigator.onLine === false) {
    showGoogleError('Google sign-in needs internet. Your local data still works offline.');
    return;
  }
  googleBusy = true;
  renderGoogleCard();
  try {
    await loadGoogleScript();
    const resp = await requestGoogleToken(clientId);
    if (!resp || !resp.access_token) {
      showGoogleError(googleTokenError(resp));
      return;
    }
    const profile = await fetchGoogleProfile(resp.access_token);
    const prev = account.google || {};
    const sameEmail = prev.email && profile.email && prev.email.toLowerCase() === String(profile.email).toLowerCase();
    account.google = {
      connected: true,
      email: String(profile.email || '').slice(0, 120),
      name: String(profile.name || '').slice(0, 120),
      picture: String(profile.picture || '').slice(0, 500),
      folderId: sameEmail ? (prev.folderId || '') : '',
      fileId: sameEmail ? (prev.fileId || '') : '',
      fileLink: sameEmail ? (prev.fileLink || '') : '',
      lastBackupAt: sameEmail ? (prev.lastBackupAt || null) : null,
      accessToken: resp.access_token,
      tokenExpiresAt: Date.now() + Math.max(60, (Number(resp.expires_in) || 3500) - 30) * 1000,
      needsAuth: false,
      connectedAt: new Date().toISOString()
    };
    saveAccounts();
    googleBusy = false;
    renderAll();
    syncSettingsControls();
    const ok = await uploadBackupToDriveNow('google-drive-connected');
    if (ok) {
      toast(`Google Drive connected as ${account.google.email || 'your Google account'}. Your backup is saved.`, 'cloud');
    }
  } catch (err) {
    console.warn('Google connect failed.', err);
    let message = err && err.message ? String(err.message) : '';
    if (/GIS_|Failed to fetch|NetworkError|Load failed/i.test(message)) {
      message = 'Google sign-in could not be loaded. Check your internet connection and try again.';
    }
    if (!message) message = 'Google sign-in did not finish. Try again.';
    showGoogleError(message);
  } finally {
    googleBusy = false;
    if (account) {
      renderAll();
      syncSettingsControls();
    }
  }
}
function disconnectGoogleDrive() {
  if (!account) return;
  clearGoogleError();
  account.google = null;
  saveAccounts();
  renderAll();
  syncSettingsControls();
  toast('Google Drive disconnected. Automatic backups download to this device again.', 'cloud-off');
}

/* ---------- Drive requests ---------- */
async function driveError(resp) {
  let message = '';
  let reason = '';
  try {
    const data = await resp.json();
    if (data && data.error) {
      message = data.error.message || '';
      if (Array.isArray(data.error.errors) && data.error.errors[0]) reason = data.error.errors[0].reason || '';
    }
  } catch (err) { /* ignore */ }
  const error = new Error(message || `Google Drive request failed (${resp.status}).`);
  error.status = resp.status;
  error.reason = reason;
  return error;
}
function friendlyDriveError(err) {
  const msg = String((err && err.message) || '');
  if (err && err.status === 401) return 'Google sign-in expired. Sign in again.';
  if (err && err.status === 403) {
    if (/has not been used|disabled|accessNotConfigured|SERVICE_DISABLED/i.test(msg)) {
      return "The Google Drive API is not enabled for this Client ID's project. Enable it in Google Cloud, then try Back up now.";
    }
    if (/insufficient|scope|permission|ACCESS_TOKEN_SCOPE/i.test(msg)) {
      return 'Google did not grant Drive access. Sign in again and allow Drive backup.';
    }
    return 'Google refused the upload. Check the Drive API and consent screen settings.';
  }
  if (err && err.status === 404) return 'The Drive folder or backup file could not be found. Try Back up now again.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Could not reach Google Drive. Check your internet connection.';
  return msg ? msg.slice(0, 220) : 'Google Drive backup failed.';
}
async function fetchGoogleProfile(token) {
  const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!resp.ok) throw await driveError(resp);
  return resp.json();
}
async function createDriveFolder(token) {
  const resp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ name: GOOGLE_DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' })
  });
  if (!resp.ok) throw await driveError(resp);
  const data = await resp.json();
  if (!data.id) throw new Error('Google Drive did not return the new folder.');
  return data;
}
function driveBackupFileName() {
  return `ritual-${slugify(account.username)}-backup.json`;
}
async function createDriveFile(token, folderId, name, payload) {
  const boundary = `ritual_backup_${Date.now().toString(36)}`;
  const metadata = {
    name,
    mimeType: 'application/json',
    parents: [folderId],
    description: 'Complete habit tracker backup from Ritual'
  };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(payload, null, 2),
    `\r\n--${boundary}--`
  ]);
  const resp = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,createdTime', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });
  if (!resp.ok) throw await driveError(resp);
  return resp.json();
}
async function updateDriveFile(token, fileId, payload) {
  const resp = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,webViewLink,modifiedTime`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(payload, null, 2)
  });
  if (!resp.ok) throw await driveError(resp);
  return resp.json();
}

/* ---------- Upload + routing ---------- */
async function uploadBackupToDriveNow(reason, attempt = 0) {
  if (!account || !googleIsConnected()) return false;
  clearGoogleError();
  const google = account.google;
  const token = google.accessToken;
  if (navigator.onLine === false) {
    showGoogleError('Google Drive needs internet. This change is still saved on this device.');
    return false;
  }
  try {
    if (!google.folderId) {
      const folder = await createDriveFolder(token);
      google.folderId = folder.id;
      saveAccounts();
    }
    const payload = buildExport(reason);
    const data = google.fileId
      ? await updateDriveFile(token, google.fileId, payload)
      : await createDriveFile(token, google.folderId, driveBackupFileName(), payload);
    if (!account || !account.google) return false;
    account.google.fileId = data.id || account.google.fileId;
    if (data.webViewLink) account.google.fileLink = data.webViewLink;
    account.google.lastBackupAt = new Date().toISOString();
    account.google.needsAuth = false;
    saveAccounts();
    updateBackupStatus(true);
    renderGoogleCard();
    return true;
  } catch (err) {
    console.warn('Google Drive backup failed.', err);
    if (err && err.status === 404 && attempt === 0) {
      if (account && account.google) {
        account.google.folderId = '';
        account.google.fileId = '';
        account.google.fileLink = '';
        saveAccounts();
      }
      return uploadBackupToDriveNow(reason, 1);
    }
    if (err && err.status === 401 && account && account.google) {
      account.google.needsAuth = true;
      account.google.accessToken = '';
      account.google.tokenExpiresAt = 0;
      saveAccounts();
    }
    const message = friendlyDriveError(err);
    showGoogleError(message);
    toast(`Google Drive backup failed: ${message}`, 'x');
    if (account) {
      updateBackupStatus(false);
      renderGoogleCard();
    }
    return false;
  }
}

async function routeBackupNow(reason) {
  if (!account) return false;
  if (googleIsConnected()) {
    if (driveReady()) {
      const ok = await uploadBackupToDriveNow(reason);
      if (ok) return true;
      await localBackup(`${reason}-local-fallback`);
      return false;
    }
    await localBackup(reason);
    return false;
  }
  await localBackup(reason);
  return false;
}

async function manualDriveBackup() {
  if (!account) return;
  if (!googleIsConnected()) {
    toast('Connect Google Drive in Customize → Data & backup first.', 'cloud');
    return;
  }
  if (!driveReady()) {
    toast('Google sign-in expired. Sign in again in Customize → Data & backup.', 'x');
    return;
  }
  const ok = await uploadBackupToDriveNow('manual-drive-backup');
  if (ok) toast('Backup saved to Google Drive.', 'cloud');
}

/* ============================================================
   Google sign-in from the start screen (data saved in Drive)
   ============================================================ */
let authGoogleBusy = false;

function clearAuthGoogleError() {
  const el = $('authGoogleError');
  if (el) { el.hidden = true; el.textContent = ''; }
}
function showAuthGoogleError(message) {
  const el = $('authGoogleError');
  if (el) { el.textContent = message; el.hidden = false; }
}
function renderAuthGoogle() {
  const btn = $('authGoogleBtn');
  if (!btn) return;
  const clientId = getGoogleClientId();
  const originEl = $('authGoogleOriginText');
  if (originEl) originEl.textContent = location.origin;
  const input = $('authGoogleClientId');
  if (input && document.activeElement !== input) input.value = clientId;
  const summary = $('authGoogleSummary');
  if (summary) summary.textContent = clientId ? 'Google Client ID saved (click to change)' : 'Set up Google sign-in (one time)';
  btn.disabled = authGoogleBusy;
  const label = $('authGoogleBtnText');
  if (label) label.textContent = authGoogleBusy ? 'Connecting to Google…' : 'Continue with Google';
  if (input) input.disabled = authGoogleBusy;
  const saveBtn = $('authGoogleSaveClientBtn');
  if (saveBtn) saveBtn.disabled = authGoogleBusy;
}
function saveAuthGoogleClientId() {
  if (authGoogleBusy) return;
  clearAuthGoogleError();
  const input = $('authGoogleClientId');
  const id = input ? input.value.trim() : '';
  if (!isValidGoogleClientId(id)) {
    showAuthGoogleError('That does not look like a Google Client ID. It ends with .apps.googleusercontent.com.');
    if (input) input.focus();
    return;
  }
  try {
    localStorage.setItem(GOOGLE_CLIENT_KEY, id);
  } catch (err) {
    showAuthGoogleError('This browser could not save the Client ID. Check that site data is allowed.');
    return;
  }
  const setup = $('authGoogleSetup');
  if (setup) setup.open = false;
  renderAuthGoogle();
  preloadGoogleScript();
  toast('Google Client ID saved. Now tap Continue with Google.', 'check');
}

// Stable local username for a Google account, safe for the Drive backup file name.
function googleUsernameFromEmail(email, salt = 1) {
  const lower = String(email || '').trim().toLowerCase();
  const local = lower.split('@')[0].replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  let h = 2166136261 ^ salt;
  const text = `${lower}|${salt}`;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
  const suffix = ((h >>> 0) % 0xffff).toString(16).padStart(4, '0');
  const base = (local || 'user').slice(0, 14).replace(/-+$/g, '') || 'user';
  return `${base}-${suffix}`.slice(0, 20);
}
function driveBackupNameFor(username) {
  return `ritual-${slugify(username)}-backup.json`;
}
function accountLinkedToEmail(emailKey) {
  let found = '';
  Object.keys(accounts).forEach((key) => {
    const rec = accounts[key];
    if (!rec || rec.isDemo) return;
    if (rec.google && rec.google.email && String(rec.google.email).toLowerCase() === emailKey) found = key;
  });
  return found;
}
async function findDriveBackupFile(token, username) {
  const name = driveBackupNameFor(username).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = `name = '${name}' and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&spaces=drive&pageSize=20&fields=files(id,name,modifiedTime,webViewLink,parents)`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!resp.ok) throw await driveError(resp);
  const data = await resp.json();
  const files = Array.isArray(data && data.files) ? data.files.slice() : [];
  files.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
  return files[0] || null;
}
async function downloadDriveBackup(token, fileId) {
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!resp.ok) throw await driveError(resp);
  return resp.json();
}

async function finishGoogleAuth(resp, profile) {
  const email = String(profile.email || '').trim();
  const emailKey = email.toLowerCase();
  const token = resp.access_token;
  const expiresAt = Date.now() + Math.max(60, (Number(resp.expires_in) || 3500) - 30) * 1000;
  const fullName = String(profile.name || email.split('@')[0] || 'Friend').trim().slice(0, 30) || 'Friend';
  const shortName = String(profile.given_name || fullName.split(' ')[0] || 'Friend').trim().slice(0, 30) || 'Friend';

  accounts = loadAccounts();
  let localKey = accountLinkedToEmail(emailKey);
  const derived = googleUsernameFromEmail(email, 1);
  if (!localKey) {
    localKey = derived;
    const taken = accounts[derived];
    const takenByOther = taken && !taken.isDemo && !(taken.google && taken.google.email && String(taken.google.email).toLowerCase() === emailKey);
    if (takenByOther) localKey = googleUsernameFromEmail(email, 2);
  }
  let record = accounts[localKey] || null;
  const previousExtra = record ? accountExtraPayload(record) : null;

  // Look for the newest full backup in the user's Google Drive.
  let driveFile = null;
  try {
    driveFile = await findDriveBackupFile(token, localKey);
  } catch (err) {
    console.warn('Google Drive lookup failed.', err);
    throw new Error(friendlyDriveError(err));
  }

  let restored = false;
  let restoredHabits = 0;
  if (driveFile) {
    let payload;
    try {
      payload = await downloadDriveBackup(token, driveFile.id);
    } catch (err) {
      console.warn('Google Drive download failed.', err);
      throw new Error(friendlyDriveError(err));
    }
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.habits) || !payload.checkins || typeof payload.checkins !== 'object' || Array.isArray(payload.checkins)) {
      throw new Error('The backup in your Google Drive could not be read. Open the Ritual Backups folder in Drive and check the file.');
    }
    const habits = sanitizeHabits(payload.habits);
    const checkins = sanitizeCheckins(payload.checkins, habits);
    const rawSettings = payload.settings && typeof payload.settings === 'object' ? payload.settings : {};
    const backupName = payload.account && payload.account.name ? String(payload.account.name).trim().slice(0, 30) : fullName;
    const joined = payload.account && payload.account.joinedAt && !Number.isNaN(new Date(payload.account.joinedAt).getTime())
      ? new Date(payload.account.joinedAt).toISOString()
      : (record && record.createdAt ? record.createdAt : new Date().toISOString());
    const settings = normalizeSettings({ ...rawSettings, displayName: rawSettings.displayName || (record && record.settings && record.settings.displayName) || shortName, autoDownload: true }, backupName || shortName);
    record = {
      username: localKey,
      name: backupName || fullName,
      salt: record ? (record.salt || '') : '',
      passwordHash: record ? (record.passwordHash || '') : '',
      createdAt: joined,
      googleSignIn: true,
      habits,
      checkins,
      settings
    };
    applyAccountExtra(record, payload.extra && typeof payload.extra === 'object' ? payload.extra : (previousExtra || {}));
    restored = true;
    restoredHabits = habits.length;
  } else if (!record) {
    const todayK = todayKey();
    const habits = starterHabits(todayK);
    const checkins = {};
    habits.forEach((h) => { checkins[h.id] = {}; });
    record = {
      username: localKey,
      name: fullName,
      salt: '',
      passwordHash: '',
      createdAt: new Date().toISOString(),
      googleSignIn: true,
      habits,
      checkins,
      settings: normalizeSettings({ displayName: shortName }, shortName)
    };
  }

  record.settings = normalizeSettings({ ...(record.settings || {}), autoDownload: true }, record.name || shortName);
  applyAccountExtra(record, accountExtraPayload(record).security.setupDone || previousExtra
    ? accountExtraPayload(record)
    : { ...accountExtraPayload(record), security: { level: 'low', pinSalt: '', pinHash: '', setupDone: true } });
  record.google = {
    connected: true,
    email: email.slice(0, 120),
    name: fullName,
    picture: String(profile.picture || '').slice(0, 500),
    folderId: driveFile && Array.isArray(driveFile.parents) && driveFile.parents[0] ? String(driveFile.parents[0]) : '',
    fileId: driveFile ? String(driveFile.id || '') : '',
    fileLink: driveFile ? String(driveFile.webViewLink || '') : '',
    lastBackupAt: driveFile && driveFile.modifiedTime && !Number.isNaN(new Date(driveFile.modifiedTime).getTime()) ? driveFile.modifiedTime : null,
    accessToken: token,
    tokenExpiresAt: expiresAt,
    needsAuth: false,
    connectedAt: new Date().toISOString()
  };
  accounts = loadAccounts();
  accounts[localKey] = record;
  if (!saveAccounts()) throw new Error('This browser could not save your data. Check that site data is allowed.');
  try { localStorage.setItem(SESSION_KEY, localKey); } catch (err) { /* session only */ }
  const googleSecurity = sanitizeSecurity(record.security);
  if (googleSecurity.level !== 'low' && googleSecurity.pinHash && typeof showSecurityGate === 'function') {
    // Google verified the sign-in. High and medium security still need the PIN.
    if (typeof showHome === 'function') showHome();
    if (typeof updateHomeSigninBar === 'function') updateHomeSigninBar();
    showSecurityGate(localKey, 'pin');
    return;
  }
  enterApp(localKey);
  if (!account) throw new Error('Google sign-in could not open your space. Try again.');

  const name = account.settings.displayName || shortName;
  if (restored) {
    toast(`Welcome back, ${name}. Your data was restored from Google Drive (${plural(restoredHabits, 'habit')}).`, 'cloud');
  } else {
    const ok = await uploadBackupToDriveNow('google-sign-in');
    toast(ok
      ? `Welcome, ${name}. Every change now saves to your Google Drive.`
      : `Welcome, ${name}. Your space is ready. Google Drive did not save yet; tap Back up now in Customize to try again.`, 'cloud');
  }
}

async function handleAuthGoogleSignIn() {
  if (authGoogleBusy) return;
  clearAuthGoogleError();
  const clientId = getGoogleClientId();
  if (!isValidGoogleClientId(clientId)) {
    const setup = $('authGoogleSetup');
    if (setup) setup.open = true;
    showAuthGoogleError('Add your Google Client ID first. It is a one-time step. The short guide below shows how.');
    const input = $('authGoogleClientId');
    if (input) input.focus();
    return;
  }
  if (navigator.onLine === false) {
    showAuthGoogleError('Google sign-in needs internet. You can still use a local account offline.');
    return;
  }
  authGoogleBusy = true;
  if (typeof setAuthBusy === 'function') setAuthBusy(true);
  renderAuthGoogle();
  try {
    await loadGoogleScript();
    const resp = await requestGoogleToken(clientId);
    if (!resp || !resp.access_token) {
      showAuthGoogleError(googleTokenError(resp));
      return;
    }
    const profile = await fetchGoogleProfile(resp.access_token);
    const email = String(profile.email || '').trim();
    if (!email) throw new Error('Google did not return your email address. Try another Google account.');
    await finishGoogleAuth(resp, profile);
  } catch (err) {
    console.warn('Google sign-in failed.', err);
    let message = err && err.message ? String(err.message) : '';
    if (/GIS_|Failed to fetch|NetworkError|Load failed/i.test(message)) {
      message = 'Google sign-in could not be loaded. Check your internet connection and try again.';
    }
    if (!message) message = 'Google sign-in did not finish. Try again.';
    showAuthGoogleError(message);
  } finally {
    authGoogleBusy = false;
    if (typeof setAuthBusy === 'function') setAuthBusy(false);
    renderAuthGoogle();
  }
}
