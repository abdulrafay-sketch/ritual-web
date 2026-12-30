/* Ritual — adaptive extras: security on opening, mood adaptor, today widgets,
   streak freeze/rest days, daily notes, badges, share, and the daily box chart. */

const SECURITY_PROMPT_KEY = 'ritual.security.prompt.v1';
const SECURITY_PENDING_KEY = 'ritual.security.pending.v1';

let securityOnboardState = { mode: 'first', username: '', level: 'low' };
let securityGateState = { username: '', mode: 'pin' };
let boxesMonthOffset = 0;
let boxesSelectedKey = todayKey();
let checkWeekOffset = 0;
let adaptiveBound = false;
let securityGateBusy = false;

/* ============================================================
   Security helpers
   ============================================================ */
function securityPromptSeen() {
  try { return localStorage.getItem(SECURITY_PROMPT_KEY) === '1'; } catch (err) { return false; }
}
function readPendingSecurity() {
  try {
    const raw = localStorage.getItem(SECURITY_PENDING_KEY);
    if (!raw) return null;
    return sanitizeSecurity(JSON.parse(raw));
  } catch (err) { return null; }
}
function storePendingSecurity(sec) {
  try { localStorage.setItem(SECURITY_PENDING_KEY, JSON.stringify(sanitizeSecurity(sec))); } catch (err) { /* ignore */ }
}
function sessionUsername() {
  try {
    const name = localStorage.getItem(SESSION_KEY);
    return name && accounts[name] ? name : '';
  } catch (err) { return ''; }
}
function latestAccountName() {
  const names = Object.keys(accounts || {});
  if (!names.length) return '';
  const saved = sessionUsername();
  if (saved) return saved;
  return names.sort((a, b) => String((accounts[b] && accounts[b].createdAt) || '').localeCompare(String((accounts[a] && accounts[a].createdAt) || '')))[0];
}
function ensureExtra(record) {
  if (!record) return;
  applyAccountExtra(record, accountExtraPayload(record));
}
function securityLevelOf(record) {
  return record && record.security ? sanitizeSecurity(record.security).level : 'low';
}

function updateHomeSigninBar() {
  const bar = $('homeSigninBar');
  if (!bar) return;
  accounts = loadAccounts();
  const uname = sessionUsername();
  const row = $('homeBarAccount');
  const userInput = $('homeSigninUsername');
  if (row) {
    if (uname) {
      const rec = accounts[uname];
      const s = normalizeSettings(rec.settings, rec.name || uname);
      const sec = sanitizeSecurity(rec.security);
      $('homeBarAvatar').textContent = avatarLabel(s, s.displayName || rec.name || uname);
      $('homeBarName').textContent = s.displayName || rec.name || uname;
      const info = SECURITY_INFO[sec.level] || SECURITY_INFO.low;
      $('homeBarMeta').textContent = `@${uname} · ${info.label} security — ${info.desc}`;
      $('homeBarOpen').textContent = sec.level === 'low' ? 'Open my space' : (sec.level === 'high' ? 'Sign in + PIN' : 'Enter PIN');
      row.hidden = false;
    } else {
      row.hidden = true;
    }
  }
  if (userInput && !userInput.value) userInput.value = uname || latestAccountName();
}

function openSecurityOnboard(opts = {}) {
  const mode = opts.mode === 'settings' ? 'settings' : 'first';
  const existing = mode === 'settings' && account ? sanitizeSecurity(account.security) : null;
  securityOnboardState = {
    mode,
    username: opts.username || latestAccountName(),
    level: opts.level || (existing ? existing.level : 'low')
  };
  const modal = $('securityOnboard');
  if (!modal) return;
  $('secOnboardTitle').textContent = mode === 'settings' ? 'Security on opening' : 'Set how Ritual opens';
  $('secOnboardLead').textContent = mode === 'settings'
    ? 'Pick the lock for this account. Changes apply the next time you open Ritual.'
    : 'Choose one level now. You can change it later in Customize → Security.';
  $('secCloseBtn').hidden = mode !== 'settings';
  $('secPin').value = '';
  $('secPinConfirm').value = '';
  $('secOnboardError').hidden = true;
  $('secOnboardError').textContent = '';
  $('securityOnboardForm').dataset.mode = mode;
  renderSecurityOnboardLevels();
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    const first = document.querySelector('#secLevelChoices .sec-level-btn.is-active');
    if (first) first.focus({ preventScroll: true });
  }, 50);
}
function renderSecurityOnboardLevels() {
  const st = securityOnboardState;
  $$('#secLevelChoices [data-sec-level]').forEach((btn) => {
    const on = btn.dataset.secLevel === st.level;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const needsPin = st.level !== 'low';
  const row = $('secPinRow');
  if (row) row.hidden = !needsPin;
  const existing = st.mode === 'settings' && account ? sanitizeSecurity(account.security) : null;
  const keep = Boolean(existing && existing.pinHash);
  if ($('secPinLabel')) $('secPinLabel').textContent = keep ? 'New PIN (leave empty to keep your current PIN)' : 'Create a 4–6 digit PIN';
  if ($('secPinConfirmLabel')) $('secPinConfirmLabel').textContent = keep ? 'Repeat the new PIN' : 'Repeat your PIN';
  if ($('secPin')) $('secPin').placeholder = keep ? 'Leave empty to keep' : '4–6 digits';
  if ($('secPinConfirm')) $('secPinConfirm').placeholder = keep ? 'Leave empty to keep' : 'Repeat PIN';
}
function closeSecurityOnboard() {
  const modal = $('securityOnboard');
  if (!modal || modal.hidden) return;
  if (securityOnboardState.mode === 'first') return; // The first-opening prompt needs a choice.
  modal.hidden = true;
  const drawer = $('settingsDrawer');
  document.body.style.overflow = drawer && !drawer.hidden ? 'hidden' : '';
}
async function saveSecurityOnboard(event) {
  if (event) event.preventDefault();
  const st = securityOnboardState;
  const err = $('secOnboardError');
  const showErr = (message, field) => {
    err.textContent = message;
    err.hidden = false;
    if (field && $(field)) $(field).focus();
  };
  err.hidden = true;
  const level = st.level;
  const existing = st.mode === 'settings' && account ? sanitizeSecurity(account.security) : null;
  const keepPin = Boolean(existing && existing.pinHash && existing.level !== 'low' && !$('secPin').value.trim() && !$('secPinConfirm').value.trim());
  let pinSalt = '';
  let pinHash = '';
  if (level !== 'low') {
    if (keepPin) {
      pinSalt = existing.pinSalt;
      pinHash = existing.pinHash;
    } else {
      const pin = $('secPin').value.trim();
      const confirm = $('secPinConfirm').value.trim();
      if (!/^\d{4,6}$/.test(pin)) { showErr('Enter a PIN with 4 to 6 digits.', 'secPin'); return; }
      if (pin !== confirm) { showErr('The two PINs do not match.', 'secPinConfirm'); return; }
      try {
        pinSalt = randomHex(16);
        pinHash = await hashPassword(pin, pinSalt);
      } catch (errPin) {
        showErr('This browser could not secure the PIN. Please try again.');
        return;
      }
    }
  }
  const config = { level, pinSalt, pinHash, setupDone: true };

  if (st.mode === 'settings') {
    if (!account) return;
    ensureExtra(account);
    account.security = config;
    $('securityOnboard').hidden = true;
    const drawer = $('settingsDrawer');
    document.body.style.overflow = drawer && !drawer.hidden ? 'hidden' : '';
    renderAll();
    syncSettingsControls();
    commit('security-changed', { delay: 250, download: false });
    const info = SECURITY_INFO[level];
    toast(`Security is set to ${info.label}. ${info.desc}`, 'shield');
    return;
  }

  // First-opening prompt.
  try { localStorage.setItem(SECURITY_PROMPT_KEY, '1'); } catch (err) { /* ignore */ }
  accounts = loadAccounts();
  const target = st.username;
  $('securityOnboard').hidden = true;
  document.body.style.overflow = '';
  if (target && accounts[target]) {
    ensureExtra(accounts[target]);
    accounts[target].security = config;
    saveAccounts();
    try { localStorage.removeItem(SECURITY_PENDING_KEY); } catch (err) { /* ignore */ }
    updateHomeSigninBar();
    if (config.level === 'low' && sessionUsername() === target) {
      enterApp(target);
    } else {
      toast(`Security is set to ${SECURITY_INFO[level].label}. ${SECURITY_INFO[level].desc}`, 'shield');
      if (sessionUsername() === target) showSecurityGate(target, level === 'high' ? 'high' : 'pin');
    }
  } else {
    storePendingSecurity(config);
    updateHomeSigninBar();
    toast(`Security saved as ${SECURITY_INFO[level].label}. New accounts on this browser will use it.`, 'shield');
  }
}

/* ---------- Opening gate: PIN only, or password + PIN for high ---------- */
function showSecurityGate(username, mode) {
  accounts = loadAccounts();
  const rec = accounts[username];
  if (!rec) return;
  ensureExtra(rec);
  const sec = sanitizeSecurity(rec.security);
  if (sec.level === 'low') { requestOpenApp(username); return; }
  const actualMode = mode === 'high' && sec.level === 'high' ? 'high' : 'pin';
  securityGateState = { username, mode: actualMode };
  const s = normalizeSettings(rec.settings, rec.name || username);
  $('gateTitle').textContent = actualMode === 'high' ? 'Sign in and unlock' : 'Enter your PIN';
  $('gateSub').textContent = actualMode === 'high'
    ? 'High security needs your password and your PIN each time you open Ritual.'
    : 'Medium security needs your PIN each time you open Ritual.';
  $('gateAccountRow').hidden = false;
  $('gateAvatar').textContent = avatarLabel(s, s.displayName || rec.name || username);
  $('gateAccountName').textContent = `${s.displayName || rec.name || username} · @${username}`;
  $('gatePasswordField').hidden = actualMode !== 'high';
  $('gatePassword').value = '';
  $('gatePin').value = '';
  $('gateError').hidden = true;
  $('gateError').textContent = '';
  $('securityGate').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    if (!$('securityGate').hidden) $(actualMode === 'high' ? 'gatePassword' : 'gatePin').focus();
  }, 60);
}
function closeSecurityGate() {
  const modal = $('securityGate');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.style.overflow = '';
  securityGateBusy = false;
  if ($('gateSubmitBtn')) $('gateSubmitBtn').disabled = false;
  updateHomeSigninBar();
}
async function verifySecurityGate(event) {
  if (event) event.preventDefault();
  if (securityGateBusy) return;
  const st = securityGateState;
  const rec = accounts[st.username];
  const err = $('gateError');
  err.hidden = true;
  if (!rec) { err.textContent = 'This account is no longer on this browser.'; err.hidden = false; return; }
  ensureExtra(rec);
  const sec = sanitizeSecurity(rec.security);
  if (sec.level === 'low') { closeSecurityGate(); enterApp(st.username); return; }
  securityGateBusy = true;
  $('gateSubmitBtn').disabled = true;
  try {
    if (st.mode === 'high') {
      const password = $('gatePassword').value;
      if (!password) { err.textContent = 'Enter your password.'; err.hidden = false; $('gatePassword').focus(); return; }
      const hash = rec.salt && rec.passwordHash ? await hashPassword(password, rec.salt) : '';
      if (!hash || hash !== rec.passwordHash) {
        err.textContent = 'That password is not correct.';
        err.hidden = false;
        $('gatePassword').value = '';
        $('gatePassword').focus();
        return;
      }
    }
    const pin = $('gatePin').value.trim();
    if (!/^\d{4,6}$/.test(pin)) {
      err.textContent = 'Enter your 4 to 6 digit PIN.';
      err.hidden = false;
      $('gatePin').focus();
      return;
    }
    const pinHash = await hashPassword(pin, sec.pinSalt);
    if (pinHash !== sec.pinHash) {
      err.textContent = 'That PIN is not correct.';
      err.hidden = false;
      $('gatePin').value = '';
      $('gatePin').focus();
      return;
    }
    try { localStorage.setItem(SESSION_KEY, st.username); } catch (err2) { /* ignore */ }
    const display = normalizeSettings(rec.settings, rec.name || st.username).displayName || st.username;
    const modal = $('securityGate');
    modal.hidden = true;
    document.body.style.overflow = '';
    enterApp(st.username);
    if (account) toast(`Welcome back, ${display}.`, 'sparkles');
  } catch (err3) {
    console.error('Security check failed.', err3);
    err.textContent = 'Could not check the PIN. Please try again.';
    err.hidden = false;
  } finally {
    securityGateBusy = false;
    if ($('gateSubmitBtn')) $('gateSubmitBtn').disabled = false;
  }
}
function requestOpenApp(username) {
  accounts = loadAccounts();
  const rec = accounts[username];
  if (!rec) return;
  ensureExtra(rec);
  const sec = sanitizeSecurity(rec.security);
  if (sec.level === 'low') {
    try { localStorage.setItem(SESSION_KEY, username); } catch (err) { /* ignore */ }
    enterApp(username);
    return;
  }
  showSecurityGate(username, sec.level === 'high' ? 'high' : 'pin');
}

/* Called after a password sign-in from Home, Intro, or the auth screen. */
function completeLocalSignIn(username, message) {
  accounts = loadAccounts();
  const rec = accounts[username];
  if (!rec) { enterApp(username); return true; }
  ensureExtra(rec);
  const sec = sanitizeSecurity(rec.security);
  if (sec.level !== 'low' && sec.pinHash) {
    // The password was just checked. Only the PIN is still needed.
    if (typeof showHome === 'function') showHome();
    updateHomeSigninBar();
    showSecurityGate(username, 'pin');
    return true;
  }
  enterApp(username);
  if (account) {
    const display = normalizeSettings(rec.settings, rec.name || username).displayName || username;
    toast(message || `Welcome back, ${display}.`, 'sparkles');
  }
  return true;
}

/* Runs once at startup, after the Home screen is shown. */
function bootSecurityGate() {
  accounts = loadAccounts();
  updateHomeSigninBar();
  if (!securityPromptSeen()) {
    openSecurityOnboard({ mode: 'first' });
    return;
  }
  const uname = sessionUsername();
  if (!uname) return;
  const rec = accounts[uname];
  if (!rec) return;
  const hadSecurity = rec.security && typeof rec.security === 'object';
  ensureExtra(rec);
  if (!hadSecurity || !rec.security.setupDone) {
    rec.security.setupDone = true;
    saveAccounts(true);
  }
  const sec = sanitizeSecurity(rec.security);
  if (sec.level === 'low') {
    enterApp(uname);
    return;
  }
  showSecurityGate(uname, sec.level === 'high' ? 'high' : 'pin');
}

/* ============================================================
   Security section inside Customize
   ============================================================ */
function updateSecuritySettingsUI() {
  if (!$('set-security') || !account) return;
  ensureExtra(account);
  const sec = sanitizeSecurity(account.security);
  $$('#securityChips [data-security-level]').forEach((btn) => {
    const on = btn.dataset.securityLevel === sec.level;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const info = SECURITY_INFO[sec.level] || SECURITY_INFO.low;
  const pinText = sec.pinHash ? 'A PIN is saved as a salted hash.' : 'No PIN is saved yet.';
  $('securityStatusText').textContent = `${info.label}: ${info.desc} ${pinText}`;
  if ($('securitySetupBtn')) $('securitySetupBtn').textContent = sec.pinHash ? 'Change PIN or level' : 'Set up a PIN';
}
function changeSecurityLevel(level) {
  if (!account || !SECURITY_INFO[level]) return;
  ensureExtra(account);
  const sec = sanitizeSecurity(account.security);
  if (level === 'low') {
    account.security = { level: 'low', pinSalt: '', pinHash: '', setupDone: true };
    saveAccounts();
    renderAll();
    syncSettingsControls();
    commit('security-changed', { delay: 250, download: false });
    toast('Security is low. Every opening goes straight to your main page.', 'shield');
    return;
  }
  if (!sec.pinHash) {
    openSecurityOnboard({ mode: 'settings', level });
    return;
  }
  account.security = { ...sec, level, setupDone: true };
  saveAccounts();
  renderAll();
  syncSettingsControls();
  commit('security-changed', { delay: 250, download: false });
  toast(`Security is set to ${SECURITY_INFO[level].label}. ${SECURITY_INFO[level].desc}`, 'shield');
}

/* ============================================================
   Mood adaptor + Today widgets
   ============================================================ */
function setMood(tier) {
  if (!account || !MOOD_INFO[tier]) return;
  if (!account.moods || typeof account.moods !== 'object') account.moods = {};
  account.moods[todayKey()] = tier;
  renderAll();
  commit('mood-changed', { delay: 300 });
  const info = MOOD_INFO[tier];
  const line = tier === 'low' ? 'Your checklist now shows the minimum version of each habit.'
    : tier === 'high' ? 'Your checklist now shows the bonus version of each habit.'
      : 'Your checklist is back to your normal habits.';
  toast(`${info.emoji} ${info.label}: ${line}`, 'sparkles');
}
function moodButtonsHTML(todayK, compact) {
  const current = moodForDay(todayK);
  return Object.keys(MOOD_INFO).map((key) => {
    const info = MOOD_INFO[key];
    const on = key === current;
    return `<button type="button" class="mood-opt${compact ? ' is-compact' : ''}${on ? ' is-active' : ''}" data-mood="${key}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(info.text)}"><span class="mood-opt-emoji" aria-hidden="true">${info.emoji}</span><span class="mood-opt-text"><strong>${esc(info.label)}</strong>${compact ? '' : `<small>${esc(info.text)}</small>`}</span></button>`;
  }).join('');
}
function renderMoodSwitcher() {
  const root = $('moodSwitcher');
  if (!root) return;
  if (!account) { root.innerHTML = ''; return; }
  const todayK = todayKey();
  const mood = moodForDay(todayK);
  const info = MOOD_INFO[mood];
  root.innerHTML = `
    <div class="mood-copy">
      <p class="eyebrow">MOOD ADAPTOR</p>
      <h2>How do you feel today?</h2>
      <p class="panel-sub">Pick your energy level. Your checklist swaps to a matching habit tier. A low-energy minimum still counts, so one hard day does not break your streak.</p>
    </div>
    <div class="mood-options" role="group" aria-label="Today's energy level">${moodButtonsHTML(todayK, false)}</div>
    <div class="mood-now is-${mood}"><span class="mood-now-emoji" aria-hidden="true">${info.emoji}</span><div><strong>${esc(info.label)}</strong><span>${esc(info.text)}</span></div></div>`;
}
function renderHabitMoodBar() {
  const bar = $('habitMoodBar');
  if (!bar || !account) return;
  const todayK = todayKey();
  const mood = moodForDay(todayK);
  const info = MOOD_INFO[mood];
  bar.innerHTML = `
    <div class="mood-inline-copy"><span class="mood-inline-emoji" aria-hidden="true">${info.emoji}</span><strong>${esc(info.label)}</strong><span>${esc(info.text)}</span></div>
    <div class="mood-inline-btns" role="group" aria-label="Today's energy level">${moodButtonsHTML(todayK, true)}</div>`;
}

function renderAdaptiveToday() {
  if (!account) return;
  renderMoodSwitcher();
  renderHabitCheckTable();
  renderPhoneWidgetInfo();
  const root = $('todayWidgets');
  if (!root) return;
  const todayK = todayKey();
  const today = todayDate();
  const mood = moodForDay(todayK);
  const info = MOOD_INFO[mood];
  const st = dayStats(todayK);
  const ps = perfectStreak();
  const active = account.habits.filter((h) => h.createdAt <= todayK);
  const protect = dayProtected(todayK);
  const freezesLeft = freezeLeftThisMonth();
  const yesterdayK = dateKey(addDays(today, -1));
  const yst = dayStats(yesterdayK);
  const yProtect = dayProtected(yesterdayK);
  const missedYesterday = yst.total > 0 && yst.done < yst.total && !yProtect;
  const yFreezeLeft = freezeLeftForMonth(yesterdayK.slice(0, 7));
  const badges = earnedBadges();
  const earned = badges.filter((b) => b.earned).length;
  const note = account.notes && account.notes[todayK] ? account.notes[todayK] : '';

  const checklist = active.length ? active.map((h) => {
    const done = isDone(h.id, todayK);
    const label = tierLabelFor(h, mood);
    return `<div class="tw-check${done ? ' is-done' : ''}">
      <span class="tw-check-icon" aria-hidden="true">${esc(h.emoji)}</span>
      <span class="tw-check-text"><strong title="${esc(label)}">${esc(label)}</strong><small>${esc(h.name)}</small></span>
      <button class="habit-check tw-check-btn${done ? ' is-done' : ''}" type="button" data-action="toggle-habit" data-id="${esc(h.id)}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${done ? 'Uncheck' : 'Check off'} ${esc(h.name)}"><svg class="icon"><use href="#i-check"></use></svg></button>
    </div>`;
  }).join('') : '<div class="tw-empty">No habits yet. Add one and your checklist will appear here.</div>';

  const badgeHtml = badges.map((b) => `<span class="tw-badge${b.earned ? ' is-earned' : ''}" title="${esc(b.name)}: ${esc(b.desc)}"><span aria-hidden="true">${b.icon}</span>${esc(b.name)}</span>`).join('');

  root.innerHTML = `
    <article class="today-widget tw-checklist">
      <div class="tw-head">
        <div><p class="eyebrow">TODAY WIDGET</p><h3>Your checklist</h3></div>
        <span class="tw-chip is-${mood}">${info.emoji} ${esc(info.short)}</span>
      </div>
      <div class="tw-checks">${checklist}</div>
      <div class="tw-foot">
        <span>${st.total ? `${st.done} of ${st.total} done today` : 'No habits today yet'}</span>
        ${active.length ? '<button class="tw-link" type="button" data-scroll="habitsSection">Open all habits →</button>' : '<button class="tw-link" type="button" data-action="add-habit">Add a habit →</button>'}
      </div>
    </article>

    <article class="today-widget tw-streak">
      <div class="tw-head">
        <div><p class="eyebrow">FORGIVING STREAK</p><h3>Streak shield</h3></div>
        <span class="tw-chip">${freezesLeft} freeze${freezesLeft === 1 ? '' : 's'} left</span>
      </div>
      <div class="tw-streak-row">
        <div class="tw-streak-value"><strong>${ps.current}</strong><span>${ps.current === 1 ? 'day' : 'days'}<small>perfect-day streak</small></span></div>
        <div class="tw-streak-note">${protect === 'freeze' ? 'A streak freeze protects today. Your streak will not break.' : protect === 'skip' ? 'Today is a rest day. Your streak will not break.' : ps.current > 0 ? 'Miss a day? Use a freeze or a rest day to keep your streak safe.' : 'Finish every habit on a day to start a streak.'}</div>
      </div>
      <div class="tw-shield-actions">
        <button class="tw-action${protect === 'freeze' ? ' is-on' : ''}" type="button" data-protect="freeze" ${protect !== 'freeze' && freezesLeft <= 0 ? 'disabled' : ''}>❄️ ${protect === 'freeze' ? 'Remove freeze' : 'Use streak freeze'}</button>
        <button class="tw-action${protect === 'skip' ? ' is-on' : ''}" type="button" data-protect="skip">🛌 ${protect === 'skip' ? 'Remove rest day' : 'Make today a rest day'}</button>
      </div>
      ${missedYesterday ? `<div class="tw-shield-yesterday">
        <span>Missed yesterday? Rescue it before you lose your streak:</span>
        <div class="tw-shield-actions">
          <button class="tw-action" type="button" data-protect="freeze" data-protect-day="${yesterdayK}" ${yFreezeLeft <= 0 ? 'disabled' : ''}>❄️ Freeze yesterday</button>
          <button class="tw-action" type="button" data-protect="skip" data-protect-day="${yesterdayK}">🛌 Make yesterday a rest day</button>
        </div>
      </div>` : ''}
      <div class="tw-foot"><span>2 freezes each month. Rest days are unlimited. Neither adds a day. You can also protect any past day in the Daily boxes chart.</span></div>
    </article>

    <article class="today-widget tw-note">
      <div class="tw-head">
        <div><p class="eyebrow">DAILY NOTE</p><h3>Note for today</h3></div>
        <span class="tw-chip">${esc(shortDate(today))}</span>
      </div>
      <label class="tw-note-field" for="todayNoteInput">
        <span class="sr-only">Note for today</span>
        <textarea id="todayNoteInput" class="text-input tw-textarea" maxlength="1000" rows="3" placeholder="How did today feel? What helped?">${esc(note)}</textarea>
      </label>
      <div class="tw-foot">
        <span>Saved with your account.</span>
        <button class="btn btn-soft btn-small" type="button" data-action="save-day-note" data-note-key="${todayK}" data-note-input="todayNoteInput">Save note</button>
      </div>
    </article>

    <article class="today-widget tw-badges">
      <div class="tw-head">
        <div><p class="eyebrow">BADGES &amp; SHARING</p><h3>Small wins</h3></div>
        <span class="tw-chip">${earned} / ${badges.length}</span>
      </div>
      <div class="tw-badges-list">${badgeHtml}</div>
      <div class="tw-foot">
        <span>Points, levels, and badges grow as you check in.</span>
        <button class="btn btn-soft btn-small" type="button" data-action="share-progress"><svg class="icon"><use href="#i-upload"></use></svg>Share progress</button>
      </div>
    </article>

    ${phoneWidgetHTML()}`;
  if (typeof syncInstallButtons === 'function') syncInstallButtons();
}

/* ============================================================
   Phone widget card + compact widget page link
   ============================================================ */
function phoneStepsText() {
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  if (standalone) return 'Ritual is already installed on this phone. Open the Today widget from your home screen.';
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'On iPhone or iPad: open the widget page, tap Share, then choose "Add to Home Screen".';
  return 'On Android: open the widget page, press the browser menu, then choose "Install app" or "Add to Home screen".';
}
function phoneWidgetHTML() {
  const todayK = todayKey();
  const active = account.habits.filter((h) => h.createdAt <= todayK).slice(0, 3);
  const st = dayStats(todayK);
  const preview = active.length
    ? active.map((h) => `<span class="tw-phone-row"><i aria-hidden="true">${esc(h.emoji)}</i><em>${esc(h.name)}</em><b class="${isDone(h.id, todayK) ? 'is-done' : ''}"></b></span>`).join('')
    : '<span class="tw-phone-empty">Your habits show here.</span>';
  return `<article class="today-widget tw-phone">
      <div class="tw-head">
        <div><p class="eyebrow">PHONE WIDGET</p><h3>App widget for your phone</h3></div>
        <span class="tw-chip">${st.done}/${st.total} done</span>
      </div>
      <div class="tw-phone-preview" aria-hidden="true">
        <div class="tw-phone-card">
          <div class="tw-phone-top"><strong>Ritual · Today</strong><span>${esc(shortDate(todayDate()))}</span></div>
          <div class="tw-phone-rows">${preview}</div>
          <div class="tw-phone-bar"><i style="width:${st.total ? st.pct : 0}%"></i></div>
        </div>
      </div>
      <div class="tw-shield-actions">
        <button class="btn btn-primary btn-small" type="button" data-install-app hidden>Install app</button>
        <a class="btn btn-soft btn-small tw-phone-link" href="widget.html">Open today widget</a>
      </div>
      <div class="tw-foot">
        <span>${esc(phoneStepsText())}</span>
        <button class="tw-link" type="button" data-open-settings data-settings-target="set-data">Phone settings →</button>
      </div>
    </article>`;
}
function renderPhoneWidgetInfo() {
  const steps = $('widgetSteps');
  if (steps) steps.textContent = phoneStepsText();
}

/* ============================================================
   Habit checking table (Today page, one week of days)
   ============================================================ */
function toggleHabitOnDay(id, dayKey) {
  if (!account || !isValidDateKey(dayKey)) return;
  const h = account.habits.find((x) => x.id === id);
  if (!h) return;
  const todayK = todayKey();
  if (dayKey > todayK) { toast('Future days open on their day.', 'calendar'); return; }
  if (dayKey < h.createdAt) { toast(`"${h.name}" starts on ${h.createdAt}.`, 'calendar'); return; }
  if (dayKey === todayK) { toggleHabit(id); return; }
  const map = account.checkins[id] || (account.checkins[id] = {});
  const next = !map[dayKey];
  if (!account.game) account.game = sanitizeGame(null);
  const game = account.game;
  let pointsMsg = '';
  if (next) {
    map[dayKey] = true;
    (game.awards[id] || (game.awards[id] = {}))[dayKey] = TASK_BASE_POINTS;
    addGamePoints(TASK_BASE_POINTS);
    pointsMsg = ` +${TASK_BASE_POINTS} points.`;
  } else {
    delete map[dayKey];
    let lost = 0;
    const entry = game.awards[id] && game.awards[id][dayKey];
    if (entry) {
      lost += entry;
      delete game.awards[id][dayKey];
      if (!Object.keys(game.awards[id]).length) delete game.awards[id];
    }
    if (lost) {
      game.points = Math.max(0, game.points - lost);
      pointsMsg = ` −${lost} points.`;
    }
  }
  renderAll();
  commit(next ? 'check-in' : 'check-in-removed', { delay: 420 });
  toast(`"${h.name}" ${next ? 'checked in' : 'unchecked'} for ${shortDate(dateFromKey(dayKey))}.${pointsMsg}`, next ? 'trophy' : 'refresh');
  if (typeof playSuccess === 'function') {
    if (next) playSuccess();
    else playPop();
  }
}
function shiftCheckWeek(delta) {
  checkWeekOffset = Math.min(0, Math.max(-104, checkWeekOffset + delta));
  renderHabitCheckTable();
}
function renderHabitCheckTable() {
  if (!account) return;
  const wrap = $('hctWrap');
  if (!wrap) return;
  const today = todayDate();
  const todayK = dateKey(today);
  const weekStart = Number(account.settings.weekStart) === 0 ? 0 : 1;
  const start = addDays(startOfWeek(today, weekStart), checkWeekOffset * 7);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, key: dateKey(date) };
  });
  if ($('hctRange')) $('hctRange').textContent = weekRangeLabel(start, days[6].date);
  if ($('hctNext')) $('hctNext').disabled = checkWeekOffset >= 0;
  if ($('hctThisWeek')) $('hctThisWeek').hidden = checkWeekOffset === 0;

  let html = `<div class="hct-grid" style="--hct-days:7"><div class="hct-corner">Habit</div>`;
  days.forEach((d) => {
    const isToday = d.key === todayK;
    const future = d.key > todayK;
    html += `<div class="hct-head${isToday ? ' is-today' : ''}${future ? ' is-future' : ''}" aria-label="${esc(longDate(d.date))}"><span>${DOW_SHORT[d.date.getDay()]}</span><b>${d.date.getDate()}</b></div>`;
  });
  const habits = account.habits.slice().sort((a, b) => a.order - b.order);
  if (!habits.length) {
    html += '<div class="hct-empty" style="grid-column:1 / -1">Add a habit to start your checking table.</div>';
  }
  habits.forEach((h) => {
    html += `<div class="hct-rowlabel" title="${esc(h.name)}"><span aria-hidden="true">${esc(h.emoji)}</span><em>${esc(h.name)}</em></div>`;
    days.forEach((d) => {
      const active = d.key >= h.createdAt && d.key <= todayK;
      const done = active && isDone(h.id, d.key);
      const isToday = d.key === todayK;
      const protect = dayProtected(d.key);
      const state = done ? 'done' : !active ? (d.key > todayK ? 'upcoming' : 'not active') : protect === 'freeze' ? 'streak freeze' : protect === 'skip' ? 'rest day' : 'not done';
      const title = `${h.name} · ${shortDate(d.date)}: ${state}`;
      html += `<button type="button" class="hct-cell${done ? ' is-done' : ''}${active ? '' : ' is-off'}${isToday ? ' is-today' : ''}${protect ? ` is-${protect}` : ''}" data-check-habit="${esc(h.id)}" data-check-day="${d.key}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${esc(title)}" title="${esc(title)}"${active ? '' : ' disabled'}><span class="hct-box"><svg class="icon"><use href="#i-check"></use></svg></span></button>`;
    });
  });
  html += '<div class="hct-rowlabel is-summary"><span aria-hidden="true">★</span><em>All done</em></div>';
  days.forEach((d) => {
    const st = dayStats(d.key);
    const activeDay = st.total > 0 && d.key <= todayK;
    const perfect = activeDay && st.done === st.total;
    const isToday = d.key === todayK;
    const future = d.key > todayK;
    const state = future ? 'upcoming' : !activeDay ? 'no habits that day' : perfect ? 'all habits complete' : `${st.done} of ${st.total} done`;
    const title = `${shortDate(d.date)}: ${state}`;
    html += `<div class="hct-sum${perfect ? ' is-perfect' : ''}${isToday ? ' is-today' : ''}${future || !activeDay ? ' is-off' : ''}" title="${esc(title)}" aria-label="${esc(title)}"><span aria-hidden="true">★</span></div>`;
  });
  html += '</div>';
  wrap.innerHTML = html;
}

function toggleDayProtection(kind, dayKey) {
  if (!account || (kind !== 'freeze' && kind !== 'skip')) return;
  const key = isValidDateKey(dayKey) ? dayKey : todayKey();
  if (key > todayKey()) return;
  if (!account.freezes || typeof account.freezes !== 'object') account.freezes = {};
  const current = dayProtected(key);
  if (current === kind) delete account.freezes[key];
  else {
    if (kind === 'freeze' && freezeLeftForMonth(key.slice(0, 7)) <= 0) {
      toast('No streak freezes left for that month. You can still make it a rest day.', 'x');
      return;
    }
    account.freezes[key] = kind;
  }
  renderAll();
  commit('streak-protection', { delay: 300 });
  const when = key === todayKey() ? 'today' : (key === dateKey(addDays(todayDate(), -1)) ? 'yesterday' : shortDate(dateFromKey(key)));
  if (current === kind) toast(kind === 'freeze' ? `Streak freeze removed for ${when}.` : `Rest day removed for ${when}.`, 'refresh');
  else if (kind === 'freeze') toast(`Streak freeze on for ${when}. Your streak is safe.`, 'shield');
  else toast(`${when[0].toUpperCase() + when.slice(1)} is a rest day. Your streak stays safe.`, 'calendar');
}

function saveDayNote(key, text) {
  if (!account || !isValidDateKey(key)) return;
  const clean = String(text == null ? '' : text).trim().slice(0, 1000);
  if (!account.notes || typeof account.notes !== 'object') account.notes = {};
  if (clean) account.notes[key] = clean;
  else delete account.notes[key];
  renderAll();
  commit('day-note', { delay: 300 });
  toast(clean ? 'Note saved.' : 'Note removed.', 'edit');
}

async function shareProgress() {
  if (!account) return;
  const today = todayDate();
  const st = dayStats(todayKey());
  const ps = perfectStreak();
  const week = buildPeriod('week', 0);
  const wi = buildInsights(week);
  const name = (account.settings && account.settings.displayName) || account.name || 'I';
  const lines = [
    `${name}'s Ritual progress`,
    `${longDate(today)}: ${st.done} of ${st.total} habits done today (${st.pct}%).`,
    `Perfect-day streak: ${ps.current} ${ps.current === 1 ? 'day' : 'days'} (best: ${ps.best}).`,
    wi.avg == null ? 'No weekly completion rate yet.' : `This week: ${wi.avg}% complete${wi.trend == null ? '' : ` (${wi.trend > 0 ? '+' : ''}${wi.trend} pts vs last week)`}.`
  ];
  const text = lines.join('\n');
  try {
    if (navigator.share) {
      await navigator.share({ title: 'My Ritual progress', text });
      toast('Progress shared.', 'upload');
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      toast('Progress copied. Paste it to a friend or accountability partner.', 'check');
      return;
    }
  } catch (err) { /* use the fallback below */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    toast(ok ? 'Progress copied. Paste it to a friend or accountability partner.' : 'Could not copy the progress text on this browser.', ok ? 'check' : 'x');
  } catch (err) {
    toast('Could not copy the progress text on this browser.', 'x');
  }
}

/* ============================================================
   Daily boxes chart (month grid: habits as rows, days as columns)
   ============================================================ */
function shiftBoxMonth(delta) {
  boxesMonthOffset = Math.min(0, boxesMonthOffset + delta);
  boxesSelectedKey = '';
  renderBoxChart();
}
function renderBoxChart() {
  if (!account) return;
  const gridWrap = $('boxesGridWrap');
  if (!gridWrap) return;
  const today = todayDate();
  const todayK = dateKey(today);
  const first = new Date(today.getFullYear(), today.getMonth() + boxesMonthOffset, 1, 12);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
  const days = [];
  for (let i = 1; i <= last.getDate(); i += 1) {
    const date = new Date(first.getFullYear(), first.getMonth(), i, 12);
    days.push({ date, key: dateKey(date), dayNum: i });
  }
  const firstKey = days[0].key;
  const lastKey = days[days.length - 1].key;
  if (!boxesSelectedKey || boxesSelectedKey < firstKey || boxesSelectedKey > lastKey || boxesSelectedKey > todayK) {
    boxesSelectedKey = boxesMonthOffset === 0 ? todayK : (lastKey > todayK ? todayK : lastKey);
  }
  if ($('boxesRange')) $('boxesRange').textContent = monthYear(first);
  if ($('boxesNext')) $('boxesNext').disabled = boxesMonthOffset >= 0;
  if ($('boxesToday')) $('boxesToday').hidden = boxesMonthOffset === 0;
  if ($('boxesMonthHint')) $('boxesMonthHint').textContent = boxesMonthOffset === 0 ? 'This month' : 'Past month';

  const notes = account.notes || {};
  const cells = [];
  days.forEach((d) => {
    const selected = d.key === boxesSelectedKey;
    const isToday = d.key === todayK;
    const future = d.key > todayK;
    cells.push(`<button type="button" class="dbox-head${selected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}${future ? ' is-future' : ''}" data-box-day="${d.key}" aria-label="Select ${esc(longDate(d.date))}" title="${esc(shortDate(d.date))}">${d.dayNum}</button>`);
  });
  let html = `<div class="dbox-grid" style="--dbox-days:${days.length}"><div class="dbox-corner">Habit</div>${cells.join('')}`;

  if (!account.habits.length) {
    html += `<div class="dbox-empty-row" style="grid-column:1 / -1">Add a habit to fill your daily boxes.</div>`;
  }
  account.habits.forEach((h) => {
    html += `<div class="dbox-rowlabel" title="${esc(h.name)}"><span aria-hidden="true">${esc(h.emoji)}</span><em>${esc(h.name)}</em></div>`;
    days.forEach((d) => {
      const active = d.key >= h.createdAt && d.key <= todayK;
      const done = active && isDone(h.id, d.key);
      const protect = dayProtected(d.key);
      const selected = d.key === boxesSelectedKey;
      const note = notes[d.key] ? ' has-note' : '';
      const cls = `dbox${done ? ' is-done' : ''}${!active ? ' is-off' : ''}${protect ? ` is-${protect}` : ''}${selected ? ' is-selected' : ''}${note}`;
      const state = done ? 'done' : !active ? (d.key > todayK ? 'upcoming' : 'not active') : protect === 'freeze' ? 'streak freeze' : protect === 'skip' ? 'rest day' : 'not done';
      const title = `${h.name} · ${shortDate(d.date)}: ${state}${notes[d.key] ? ' · has a note' : ''}`;
      html += `<button type="button" class="${cls}" data-box-day="${d.key}" title="${esc(title)}" aria-label="${esc(title)}"${!active ? ' disabled' : ''}><i></i></button>`;
    });
  });

  // Summary row: one box for each day. It fills only when every habit for that day is done.
  html += '<div class="dbox-rowlabel is-summary"><span aria-hidden="true">★</span><em>All done</em></div>';
  days.forEach((d) => {
    const st = dayStats(d.key);
    const activeDay = st.total > 0 && d.key <= todayK;
    const perfect = activeDay && st.done === st.total;
    const protect = dayProtected(d.key);
    const selected = d.key === boxesSelectedKey;
    const future = d.key > todayK;
    const note = notes[d.key] ? ' has-note' : '';
    const cls = `dbox dbox-all${perfect ? ' is-perfect' : ''}${protect ? ` is-${protect}` : ''}${selected ? ' is-selected' : ''}${future || !activeDay ? ' is-off' : ''}${note}`;
    const state = future ? 'upcoming' : !activeDay ? 'no habits that day' : perfect ? 'all habits complete' : protect === 'freeze' ? 'streak freeze' : protect === 'skip' ? 'rest day' : `${st.done} of ${st.total} done`;
    const title = `${shortDate(d.date)}: ${state}${notes[d.key] ? ' · has a note' : ''}`;
    html += `<button type="button" class="${cls}" data-box-day="${d.key}" title="${esc(title)}" aria-label="${esc(title)}"${future ? ' disabled' : ''}><i></i><span aria-hidden="true">★</span></button>`;
  });
  html += '</div>';
  gridWrap.innerHTML = html;

  if ($('boxNoteLabel')) $('boxNoteLabel').textContent = `Note for ${longDate(dateFromKey(boxesSelectedKey))}`;
  if ($('boxNoteInput')) $('boxNoteInput').value = notes[boxesSelectedKey] || '';
  const protectRow = $('boxProtectRow');
  if (protectRow) {
    const selProtect = dayProtected(boxesSelectedKey);
    const canProtect = boxesSelectedKey <= todayK;
    protectRow.hidden = !canProtect;
    if (canProtect) {
      const left = freezeLeftForMonth(boxesSelectedKey.slice(0, 7));
      const freezeBtn = $('boxProtectFreeze');
      const skipBtn = $('boxProtectSkip');
      const isToday = boxesSelectedKey === todayK;
      const dayWord = isToday ? 'today' : 'this day';
      if (freezeBtn) {
        freezeBtn.textContent = selProtect === 'freeze' ? '❄️ Remove freeze' : `❄️ Freeze ${dayWord}`;
        freezeBtn.classList.toggle('is-on', selProtect === 'freeze');
        freezeBtn.disabled = selProtect !== 'freeze' && left <= 0;
      }
      if (skipBtn) {
        skipBtn.textContent = selProtect === 'skip' ? '🛌 Remove rest day' : `🛌 Make ${dayWord} a rest day`;
        skipBtn.classList.toggle('is-on', selProtect === 'skip');
      }
    }
  }
}

/* ============================================================
   Init + events
   ============================================================ */
function initAdaptive() {
  if (adaptiveBound) return;
  adaptiveBound = true;

  const homeForm = $('homeSigninForm');
  if (homeForm) {
    homeForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (authBusy) return;
      const err = $('homeSigninError');
      if (err) { err.hidden = true; err.textContent = ''; }
      await signInWithPassword({
        username: $('homeSigninUsername').value,
        password: $('homeSigninPassword').value,
        errorId: 'homeSigninError',
        userField: 'homeSigninUsername',
        passField: 'homeSigninPassword',
        form: homeForm
      });
    });
  }
  const openBtn = $('homeBarOpen');
  if (openBtn) openBtn.addEventListener('click', () => {
    const uname = sessionUsername();
    if (uname) requestOpenApp(uname);
  });

  const onboardForm = $('securityOnboardForm');
  if (onboardForm) onboardForm.addEventListener('submit', saveSecurityOnboard);
  const gateForm = $('securityGateForm');
  if (gateForm) gateForm.addEventListener('submit', verifySecurityGate);

  if ($('securitySetupBtn')) $('securitySetupBtn').addEventListener('click', () => openSecurityOnboard({ mode: 'settings' }));
  if ($('boxesPrev')) $('boxesPrev').addEventListener('click', () => shiftBoxMonth(-1));
  if ($('hctPrev')) $('hctPrev').addEventListener('click', () => shiftCheckWeek(-1));
  if ($('hctNext')) $('hctNext').addEventListener('click', () => shiftCheckWeek(1));
  if ($('hctThisWeek')) $('hctThisWeek').addEventListener('click', () => { checkWeekOffset = 0; renderHabitCheckTable(); });
  if ($('boxesNext')) $('boxesNext').addEventListener('click', () => shiftBoxMonth(1));
  if ($('boxesToday')) $('boxesToday').addEventListener('click', () => { boxesMonthOffset = 0; boxesSelectedKey = todayKey(); renderBoxChart(); });
  if ($('boxNoteSave')) $('boxNoteSave').addEventListener('click', () => saveDayNote(boxesSelectedKey, $('boxNoteInput') ? $('boxNoteInput').value : ''));
  if ($('boxProtectFreeze')) $('boxProtectFreeze').addEventListener('click', () => toggleDayProtection('freeze', boxesSelectedKey));
  if ($('boxProtectSkip')) $('boxProtectSkip').addEventListener('click', () => toggleDayProtection('skip', boxesSelectedKey));

  document.addEventListener('click', (event) => {
    const secLevel = event.target.closest('[data-sec-level]');
    if (secLevel) {
      securityOnboardState.level = secLevel.dataset.secLevel;
      $('secOnboardError').hidden = true;
      renderSecurityOnboardLevels();
      return;
    }
    const closeOnboard = event.target.closest('[data-action="close-security-onboard"]');
    if (closeOnboard) { closeSecurityOnboard(); return; }
    const closeGate = event.target.closest('[data-action="close-security-gate"]');
    if (closeGate) { closeSecurityGate(); return; }
    const moodBtn = event.target.closest('[data-mood]');
    if (moodBtn) { setMood(moodBtn.dataset.mood); return; }
    const protectBtn = event.target.closest('[data-protect]');
    if (protectBtn) {
      if (protectBtn.disabled) return;
      toggleDayProtection(protectBtn.dataset.protect, protectBtn.dataset.protectDay || todayKey());
      return;
    }
    const securityChip = event.target.closest('[data-security-level]');
    if (securityChip) { changeSecurityLevel(securityChip.dataset.securityLevel); return; }
    const shareBtn = event.target.closest('[data-action="share-progress"]');
    if (shareBtn) { shareProgress(); return; }
    const saveNoteBtn = event.target.closest('[data-action="save-day-note"]');
    if (saveNoteBtn) {
      const input = $(saveNoteBtn.dataset.noteInput || '');
      const key = saveNoteBtn.dataset.noteKey || boxesSelectedKey;
      saveDayNote(key, input ? input.value : '');
      return;
    }
    const boxDay = event.target.closest('[data-box-day]');
    if (boxDay) {
      if (boxDay.disabled) return;
      boxesSelectedKey = boxDay.dataset.boxDay;
      renderBoxChart();
      return;
    }
    const checkCell = event.target.closest('[data-check-habit]');
    if (checkCell) {
      if (checkCell.disabled) return;
      toggleHabitOnDay(checkCell.dataset.checkHabit, checkCell.dataset.checkDay);
      return;
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const gate = $('securityGate');
    if (gate && !gate.hidden) { closeSecurityGate(); return; }
    const onboard = $('securityOnboard');
    if (onboard && !onboard.hidden && securityOnboardState.mode === 'settings') closeSecurityOnboard();
  });

  // Enter moves from PIN to confirm, then saves.
  if ($('secPin')) {
    $('secPin').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !$('secPinRow').hidden) {
        event.preventDefault();
        $('secPinConfirm').focus();
      }
    });
  }
  updateHomeSigninBar();
  renderPhoneWidgetInfo();
}
