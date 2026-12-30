/* Ritual — accounts, events, import, startup */

function clearAuthErrors() {
  ['signupError', 'signinError'].forEach((id) => {
    const el = $(id);
    if (el) { el.hidden = true; el.textContent = ''; }
  });
}

function setFormError(id, message, fieldId) {
  const el = $(id);
  if (el) { el.textContent = message; el.hidden = false; }
  if (fieldId && $(fieldId)) $(fieldId).focus();
}

function setAuthBusy(busy) {
  authBusy = busy;
  ['signupBtn', 'signinBtn', 'authGoogleBtn'].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = busy;
  });
}

function resetPasswordToggles() {
  $$('.password-toggle').forEach((btn) => {
    const input = $(btn.dataset.passwordTarget);
    if (input) input.type = 'password';
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', 'Show password');
    const use = btn.querySelector('use');
    if (use) use.setAttribute('href', '#i-eye');
  });
}

function togglePasswordVisibility(btn) {
  const input = $(btn.dataset.passwordTarget);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  const use = btn.querySelector('use');
  if (use) use.setAttribute('href', show ? '#i-eye-off' : '#i-eye');
  input.focus({ preventScroll: true });
}

function setAuthTab(tab) {
  const t = tab === 'signin' ? 'signin' : 'signup';
  $$('#authScreen [data-auth-tab]').forEach((b) => {
    const on = b.dataset.authTab === t;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $('signupForm').hidden = t !== 'signup';
  $('signinForm').hidden = t !== 'signin';
  $('authTitle').textContent = t === 'signup' ? 'Create your space' : 'Welcome back';
  $('authSub').textContent = t === 'signup'
    ? 'A private corner for your habits, your graphs, and your progress.'
    : 'Sign in to pick up where you left off.';
  clearAuthErrors();
}

function hideStartScreens() {
  const home = $('homeScreen');
  const intro = $('introScreen');
  if (home) home.hidden = true;
  if (intro) intro.hidden = true;
}

function showStartScreen(id) {
  pendingEntryPage = '';
  if (typeof closeGame === 'function') closeGame();
  hideSettingsInstant();
  closeHabitModalInstant();
  closeSidebar();
  document.body.style.overflow = '';
  $('appShell').hidden = true;
  $('authScreen').hidden = true;
  $('homeScreen').hidden = id !== 'home';
  $('introScreen').hidden = id !== 'intro';
  resetAuthLook();
  window.scrollTo(0, 0);
  if (typeof restartHomeShowcase === 'function') restartHomeShowcase();
  if (typeof updateHomeSigninBar === 'function') updateHomeSigninBar();
}

function showHome() { showStartScreen('home'); }
function showIntro() { showStartScreen('intro'); }

function showAuth(preferredTab) {
  if (typeof closeGame === 'function') closeGame();
  hideSettingsInstant();
  closeHabitModalInstant();
  closeSidebar();
  document.body.style.overflow = '';
  accounts = loadAccounts();
  account = null;
  hideStartScreens();
  $('appShell').hidden = true;
  $('authScreen').hidden = false;
  resetAuthLook();
  clearAuthErrors();
  $('signinPassword').value = '';
  $('signupPassword').value = '';
  resetPasswordToggles();
  if (typeof clearAuthGoogleError === 'function') clearAuthGoogleError();
  if (typeof renderAuthGoogle === 'function') {
    renderAuthGoogle();
    if (typeof preloadGoogleScript === 'function') preloadGoogleScript();
  }
  const hasAccounts = Object.keys(accounts).length > 0;
  setAuthTab(preferredTab || (hasAccounts ? 'signin' : 'signup'));
}

/* Set by a highlight card on the Home page: the page to open after sign in. */
let pendingEntryPage = '';

function enterApp(username) {
  accounts = loadAccounts();
  const record = accounts[username];
  if (!record) { showAuth(); return; }
  account = record;
  account.name = String(account.name || account.username || 'Friend').trim().slice(0, 30) || 'Friend';
  account.habits = sanitizeHabits(account.habits);
  account.checkins = sanitizeCheckins(account.checkins, account.habits);
  account.game = sanitizeGame(account.game);
  account.profile = sanitizeProfile(account.profile);
  account.automations = sanitizeAutomations(account.automations, account.habits);
  account.alarms = sanitizeAlarms(account.alarms);
  applyAccountExtra(account, accountExtraPayload(account));
  if (typeof resetCoach === 'function') resetCoach();
  if (typeof closeCoachDock === 'function') closeCoachDock();
  account.settings = normalizeSettings(account.settings, account.name);
  account.google = typeof sanitizeGoogleAccount === 'function' ? sanitizeGoogleAccount(account.google) : null;

  view = { period: account.settings.defaultPeriod, chartType: account.settings.defaultChart, offset: 0 };
  lastBackupAt = null;
  backupCount = 0;
  chartMeta = null;
  lastChartWidth = 0;
  justChecking = null;
  clearTimeout(resizeTimer);
  clearTimeout(downloadTimer);
  downloadTimer = null;
  pendingDownloadReason = null;

  if (typeof closeGame === 'function') closeGame();
  closeSidebar();
  hideSettingsInstant();
  closeHabitModalInstant();
  document.body.style.overflow = '';
  hideStartScreens();
  $('authScreen').hidden = true;
  $('appShell').hidden = false;
  showAppPage(account.settings.startPage || 'today');
  renderAll();
  syncSettingsControls();
  // The enter save is not a user change: keep it out of the database sync queue.
  saveAccounts(true);
  window.scrollTo(0, 0);
  ensurePersistentStorage();
  updateOfflineLabels();
  if (typeof onEnterAuto === 'function') onEnterAuto();
  if (typeof onEnterWeather === 'function') onEnterWeather();
  if (pendingEntryPage) {
    const target = pendingEntryPage;
    pendingEntryPage = '';
    if (target === 'data') openSettings('set-data');
    else showAppPage(target);
    window.scrollTo(0, 0);
  }
  if (typeof cloudOnEnter === 'function') cloudOnEnter(username);
}

/* ---------- Offline support + data protection ---------- */
let persistChecked = false;

function updateOfflineLabels() {
  const online = navigator.onLine !== false;
  const badge = $('offlineBadge');
  if (badge) badge.hidden = online;
  const label = $('offlineReadyLabel');
  if (!label) return;
  if (!('serviceWorker' in navigator)) {
    label.textContent = 'This browser does not support offline mode. Your data still stays in this browser.';
  } else if (navigator.serviceWorker.controller) {
    label.textContent = online
      ? 'Offline mode is ready. This app opens without internet, and your data stays in this browser.'
      : 'You are offline. The app still works, and every change saves on this device.';
  } else {
    label.textContent = 'Setting up offline mode. Keep this page open for a moment, then reload.';
  }
}

function handleNetworkChange(showToast) {
  const online = navigator.onLine !== false;
  updateOfflineLabels();
  if (!showToast) return;
  if (online) {
    toast('You are back online. Everything is still saved.', 'check');
  } else if (account) {
    toast('You are offline. The app still works and saves on this device.', 'cloud-off');
  }
}

function registerOfflineSupport() {
  window.addEventListener('online', () => handleNetworkChange(true));
  window.addEventListener('offline', () => handleNetworkChange(true));
  updateOfflineLabels();
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', updateOfflineLabels);
  navigator.serviceWorker.register('./sw.js')
    .then(() => {
      updateOfflineLabels();
      return navigator.serviceWorker.ready;
    })
    .then(updateOfflineLabels)
    .catch((err) => {
      console.warn('Offline setup failed.', err);
      updateOfflineLabels();
    });
}

async function ensurePersistentStorage() {
  if (persistChecked) return;
  persistChecked = true;
  try {
    if (!(navigator.storage && navigator.storage.persist)) return;
    if (navigator.storage.persisted && await navigator.storage.persisted()) return;
    await navigator.storage.persist();
  } catch (err) {
    console.warn('Persistent storage request was skipped.', err);
  }
}

/* ---------- Auth actions ---------- */
async function handleSignup(event) {
  event.preventDefault();
  if (authBusy) return;
  clearAuthErrors();
  const name = $('signupName').value.trim().replace(/\s+/g, ' ').slice(0, 30);
  const username = $('signupUsername').value.trim().toLowerCase();
  const password = $('signupPassword').value;
  const starters = $('signupStarters').checked;

  if (!name) { setFormError('signupError', 'Please enter your name.', 'signupName'); return; }
  if (!/^[a-z0-9._-]{3,20}$/.test(username)) {
    setFormError('signupError', 'Use 3–20 characters for the username: letters, numbers, dots, dashes, or underscores.', 'signupUsername');
    return;
  }
  if (username === DEMO_USERNAME) {
    setFormError('signupError', 'That username is reserved for the demo. Pick another one.', 'signupUsername');
    return;
  }
  accounts = loadAccounts();
  if (accounts[username]) {
    setFormError('signupError', 'That username is already taken in this browser. Try another one.', 'signupUsername');
    return;
  }
  if (password.length < 6) {
    setFormError('signupError', 'Your password needs at least 6 characters.', 'signupPassword');
    return;
  }

  setAuthBusy(true);
  try {
    const salt = randomHex(16);
    const passwordHash = await hashPassword(password, salt);
    const createdAt = new Date().toISOString();
    const todayK = todayKey();
    const habits = starters ? starterHabits(todayK) : [];
    const checkins = {};
    habits.forEach((h) => { checkins[h.id] = {}; });
    const pendingSecurity = typeof readPendingSecurity === 'function' ? readPendingSecurity() : null;
    const record = {
      username,
      name,
      salt,
      passwordHash,
      createdAt,
      habits,
      checkins,
      settings: normalizeSettings({ displayName: name }, name)
    };
    applyAccountExtra(record, { security: pendingSecurity || { level: 'low', setupDone: true } });
    try { localStorage.removeItem(SECURITY_PENDING_KEY); } catch (err) { /* ignore */ }
    accounts = loadAccounts();
    accounts[username] = record;
    if (!saveAccounts()) throw new Error('SAVE_FAILED');
    try { localStorage.setItem(SESSION_KEY, username); } catch (err) { /* session only */ }
    $('signupForm').reset();
    resetPasswordToggles();
    enterApp(username);
    if (account) {
      localBackup('account-created');
      toast(`Welcome, ${name}. Your space is ready. It saves to the database automatically and a backup download has started.`, 'sparkles');
    }
  } catch (err) {
    console.error('Sign up failed.', err);
    if (err && err.message === 'NO_CRYPTO') {
      setFormError('signupError', 'This browser cannot create a secure account on this page. Open the site with HTTPS and try again.');
    } else if (err && err.message !== 'SAVE_FAILED') {
      setFormError('signupError', 'Something went wrong while creating your account. Please try again.');
    }
  } finally {
    setAuthBusy(false);
  }
}

async function signInWithPassword(opts) {
  const username = String(opts.username || '').trim().toLowerCase();
  const password = String(opts.password || '');
  const errorId = opts.errorId || 'signinError';
  const passField = opts.passField || 'signinPassword';
  clearAuthErrors();
  if (!username || !password) {
    setFormError(errorId, 'Enter your username and password.', !username ? (opts.userField || 'signinUsername') : passField);
    return false;
  }
  accounts = loadAccounts();
  const record = accounts[username];
  if (!record || !record.passwordHash || !record.salt) {
    // No local copy on this browser: try the database account instead.
    if (typeof cloudRemoteSignin === 'function') {
      setAuthBusy(true);
      let remote = null;
      try {
        remote = await cloudRemoteSignin(username, password);
      } catch (err) {
        remote = null;
      } finally {
        setAuthBusy(false);
      }
      if (remote) {
        accounts = loadAccounts();
        accounts[username] = remote;
        saveAccounts();
        try { localStorage.setItem(SESSION_KEY, username); } catch (err) { /* session only */ }
        const display = (remote.settings && remote.settings.displayName) || remote.name || 'Friend';
        if (opts.form) opts.form.reset();
        resetPasswordToggles();
        return completeLocalSignIn(username, `Welcome back, ${display}. Your data was loaded from the database.`);
      }
    }
    setFormError(errorId, 'That username and password do not match.', passField);
    return false;
  }
  setAuthBusy(true);
  try {
    const hash = await hashPassword(password, record.salt);
    if (hash !== record.passwordHash) {
      setFormError(errorId, 'That username and password do not match.', passField);
      const field = $(passField);
      if (field) { field.value = ''; field.focus(); }
      return false;
    }
    try { localStorage.setItem(SESSION_KEY, username); } catch (err) { /* session only */ }
    const display = (record.settings && record.settings.displayName) || record.name || 'Friend';
    if (opts.form) opts.form.reset();
    resetPasswordToggles();
    return completeLocalSignIn(username, `Welcome back, ${display}.`);
  } catch (err) {
    console.error('Sign in failed.', err);
    if (err && err.message === 'NO_CRYPTO') {
      setFormError(errorId, 'This browser cannot check passwords on this page. Open the site with HTTPS and try again.');
    } else {
      setFormError(errorId, 'Something went wrong while signing in. Please try again.');
    }
    return false;
  } finally {
    setAuthBusy(false);
  }
}

async function handleSignin(event) {
  event.preventDefault();
  if (authBusy) return;
  await signInWithPassword({
    username: $('signinUsername').value,
    password: $('signinPassword').value,
    errorId: 'signinError',
    userField: 'signinUsername',
    passField: 'signinPassword',
    form: $('signinForm')
  });
}

function signOut() {
  if (!account) return;
  if (typeof cloudLeave === 'function') cloudLeave();
  const first = (account.settings.displayName || 'friend').split(' ')[0];
  try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
  clearTimeout(downloadTimer);
  downloadTimer = null;
  pendingDownloadReason = null;
  hideSettingsInstant();
  closeHabitModalInstant();
  closeSidebar();
  document.body.style.overflow = '';
  showAuth('signin');
  toast(`Signed out. See you soon, ${first}.`, 'logout');
}

function deleteAccount() {
  if (!account) return;
  const username = account.username;
  const ok = window.confirm(`Delete @${username} and all of its habits, check-ins, and settings from this browser? This cannot be undone. Download a backup first if you need it.`);
  if (!ok) return;
  clearTimeout(downloadTimer);
  downloadTimer = null;
  pendingDownloadReason = null;
  if (typeof cloudLeave === 'function') cloudLeave();
  accounts = loadAccounts();
  delete accounts[username];
  saveAccounts();
  if (typeof cloudDeleteAccount === 'function') cloudDeleteAccount(username);
  try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
  hideSettingsInstant();
  closeHabitModalInstant();
  closeSidebar();
  document.body.style.overflow = '';
  showAuth();
  toast('Account deleted from this browser.', 'trash');
}

/* ---------- Data actions ---------- */
async function manualDownload() {
  if (!account) return;
  const inFolder = await localBackup('manual-download');
  toast(inFolder
    ? 'Full backup saved in your backup folder. It includes your profile, settings, habits, and check-ins.'
    : 'Full backup downloaded. It includes your profile, settings, habits, and check-ins.', 'download');
}

async function handleImportFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file || !account) return;
  if (file.size > 15 * 1024 * 1024) {
    toast('That file is too large to import.', 'x');
    return;
  }
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.habits) || !data.checkins || typeof data.checkins !== 'object' || Array.isArray(data.checkins)) {
      throw new Error('BAD_SHAPE');
    }
    if (data.appId && data.appId !== APP_ID) throw new Error('BAD_APP');
    const rawSettings = data.settings && typeof data.settings === 'object' ? data.settings : {};
    const importedHabits = sanitizeHabits(data.habits);
    const importedCheckins = sanitizeCheckins(data.checkins, importedHabits);
    const importedSettings = normalizeSettings(
      { ...rawSettings, displayName: rawSettings.displayName || account.settings.displayName },
      account.name
    );
    const ok = window.confirm(`Import this backup? It will replace the habits, check-ins, and customization in @${account.username}'s space.`);
    if (!ok) return;

    clearTimeout(downloadTimer);
    downloadTimer = null;
    pendingDownloadReason = null;
    account.habits = importedHabits;
    account.checkins = importedCheckins;
    account.settings = importedSettings;
    if (data.game) account.game = sanitizeGame(data.game);
    if (data.profile)     account.profile = sanitizeProfile(data.profile);
    account.automations = Array.isArray(data.automations) ? sanitizeAutomations(data.automations, importedHabits) : [];
    account.alarms = Array.isArray(data.alarms) ? sanitizeAlarms(data.alarms) : [];
    applyAccountExtra(account, data.extra || accountExtraPayload(account));
    view = { period: account.settings.defaultPeriod, chartType: account.settings.defaultChart, offset: 0 };
    renderAll();
    syncSettingsControls();
    saveAccounts();
    const savedToDrive = await routeBackupNow('backup-imported');
    toast(savedToDrive
      ? 'Backup imported and saved to Google Drive.'
      : 'Backup imported. A fresh backup of the restored data was saved.', 'upload');
  } catch (err) {
    console.warn('Import failed.', err);
    toast('That file is not a valid backup from this app.', 'x');
  }
}

/* ---------- Delegated events ---------- */
function handleDocumentClick(event) {
  const gotoEl = event.target.closest('[data-goto]');
  if (gotoEl) {
    event.preventDefault();
    const target = gotoEl.dataset.goto;
    if (target === 'home') { showHome(); return; }
    if (target === 'intro') { showIntro(); return; }
    if (target === 'auth') { showAuth(gotoEl.dataset.authTabTarget || 'signup'); return; }
  }

  const coachAskEl = event.target.closest('[data-coach-ask]');
  if (coachAskEl) {
    askCoach(coachAskEl.dataset.coachAsk);
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;
    if (action === 'goto-coach') { closeSidebar(); showAppPage('coach'); return; }
    if (action === 'refresh-weather') { if (typeof refreshWeather === 'function') refreshWeather(true); return; }
    if (action === 'smart-chat-apply') { if (typeof applySmartChatApply === 'function') applySmartChatApply(actionEl.dataset.index, false); return; }
    if (action === 'smart-chat-dismiss') { if (typeof applySmartChatApply === 'function') applySmartChatApply(actionEl.dataset.index, true); return; }
    if (action === 'add-habit') { event.preventDefault(); openHabitModal(); return; }
    if (action === 'coach-add-habit') { addCoachHabit(actionEl); return; }
    if (action === 'toggle-coach-dock') { toggleCoachDock(); return; }
    if (action === 'close-habit-modal') { closeHabitModal(); return; }
    if (action === 'toggle-habit') { toggleHabit(actionEl.dataset.id); return; }
    if (action === 'play-game') { if (account) openGame(actionEl.dataset.game); return; }
    if (action === 'close-game') { closeGame(); return; }
    if (action === 'edit-habit') { openHabitModal(actionEl.dataset.id); return; }
    if (action === 'close-settings') { closeSettings(); return; }
    if (action === 'open-sidebar') { openSidebar(); return; }
    if (action === 'close-sidebar') { closeSidebar(); return; }
    if (action === 'download-data') { manualDownload(); return; }
    if (action === 'backup-to-drive') { manualDriveBackup(); return; }
    if (action === 'import-backup') { const inp = $('importFile'); if (inp) inp.click(); return; }
    if (action === 'sign-out') { signOut(); return; }
    if (action === 'delete-account') { deleteAccount(); return; }
    if (action === 'chart-now') { view.offset = 0; renderAnalytics(); return; }
    return;
  }

  const periodBtn = event.target.closest('#periodControl [data-period]');
  if (periodBtn) {
    if (!account) return;
    const period = periodBtn.dataset.period;
    if (view.period !== period) {
      view.period = period;
      view.offset = 0;
      renderAnalytics();
    }
    return;
  }
  const typeBtn = event.target.closest('#chartTypeControl [data-chart]');
  if (typeBtn) {
    if (!account) return;
    const type = typeBtn.dataset.chart;
    if (view.chartType !== type) {
      view.chartType = type;
      renderAnalytics();
    }
    return;
  }

  const openSettingsEl = event.target.closest('[data-open-settings]');
  if (openSettingsEl) {
    event.preventDefault();
    openSettings(openSettingsEl.dataset.settingsTarget || '');
    return;
  }

  const scrollEl = event.target.closest('[data-scroll]');
  if (scrollEl) {
    closeSidebar();
    showAppPage(scrollEl.dataset.scroll);
  }
}

function handleKeydown(event) {
  if (event.key !== 'Escape') return;
  const dockPanel = $('coachDockPanel');
  if (dockPanel && !dockPanel.hidden) { closeCoachDock(); return; }
  const gameModal = $('gameModal');
  if (gameModal && !gameModal.hidden) { closeGame(); return; }
  const gamePage = $('pageGamePlay');
  if (gamePage && !gamePage.hidden) { closeGame(); return; }
  const modal = $('habitModal');
  if (modal && !modal.hidden) { closeHabitModal(); return; }
  const drawer = $('settingsDrawer');
  if (drawer && !drawer.hidden) { closeSettings(); return; }
  const sidebar = $('sidebar');
  if (sidebar && sidebar.classList.contains('is-open')) closeSidebar();
}

function bindEvents() {
  $$('#authScreen [data-auth-tab]').forEach((b) => {
    b.addEventListener('click', () => setAuthTab(b.dataset.authTab));
  });
  $('signupForm').addEventListener('submit', handleSignup);
  $('signinForm').addEventListener('submit', handleSignin);

  $$('.password-toggle').forEach((btn) => {
    btn.addEventListener('click', () => togglePasswordVisibility(btn));
  });

  $('authGoogleBtn').addEventListener('click', handleAuthGoogleSignIn);
  $('authGoogleSaveClientBtn').addEventListener('click', saveAuthGoogleClientId);
  $('authGoogleClientId').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveAuthGoogleClientId();
    }
  });

  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('keydown', handleKeydown);

  const coachForm = $('coachForm');
  if (coachForm) {
    coachForm.addEventListener('input', updateProfileFromForm);
    coachForm.addEventListener('change', updateProfileFromForm);
  }
  const coachChatForm = $('coachChatForm');
  if (coachChatForm) coachChatForm.addEventListener('submit', handleCoachChatSubmit);
  const coachDockForm = $('coachDockForm');
  if (coachDockForm) coachDockForm.addEventListener('submit', handleCoachDockSubmit);
  const coachGoogleForm = $('coachGoogleForm');
  if (coachGoogleForm) coachGoogleForm.addEventListener('submit', handleCoachGoogleSearch);

  const drawer = $('settingsDrawer');
  drawer.addEventListener('click', handleDrawerClick);
  drawer.addEventListener('input', handleSettingsInput);
  drawer.addEventListener('change', handleSettingsChange);
  $('resetCustomizationBtn').addEventListener('click', resetCustomization);

  $('chartPrev').addEventListener('click', () => {
    if (!account) return;
    view.offset -= 1;
    renderAnalytics();
  });
  $('chartNext').addEventListener('click', () => {
    if (!account || view.offset >= 0) return;
    view.offset += 1;
    if (view.offset > 0) view.offset = 0;
    renderAnalytics();
  });

  $('habitForm').addEventListener('submit', saveHabit);
  $('habitDeleteBtn').addEventListener('click', deleteHabitFromModal);
  $('habitName').addEventListener('input', () => {
    $('habitError').hidden = true;
    updateHabitPreview();
  });
  $('habitTarget').addEventListener('change', updateHabitPreview);
  $('emojiGrid').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-emoji]');
    if (!btn) return;
    habitModalState.emoji = btn.dataset.emoji;
    habitModalState.custom = false;
    $('habitEmojiCustom').value = '';
    renderHabitPickers();
    updateHabitPreview();
  });
  $('colorGrid').addEventListener('click', (event) => {
    const btn = event.target.closest('[data-color]');
    if (!btn) return;
    habitModalState.color = btn.dataset.color;
    renderHabitPickers();
    updateHabitPreview();
  });
  $('habitEmojiCustom').addEventListener('input', (event) => {
    const val = event.target.value.trim();
    if (val) {
      habitModalState.emoji = Array.from(val).slice(0, 4).join('');
      habitModalState.custom = true;
    } else {
      habitModalState.custom = false;
      if (!EMOJIS.includes(habitModalState.emoji)) habitModalState.emoji = EMOJIS[0];
    }
    renderHabitPickers();
    updateHabitPreview();
  });

  $('importFile').addEventListener('change', handleImportFile);

  $('chooseBackupFolderBtn').addEventListener('click', () => {
    if (backupFolderState === 'prompt') allowBackupFolder();
    else chooseBackupFolder();
  });
  $('unlinkBackupFolderBtn').addEventListener('click', unlinkBackupFolder);

  $('saveGoogleClientBtn').addEventListener('click', saveGoogleClientId);
  $('googleClientId').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveGoogleClientId();
    }
  });
  $('googleSignInBtn').addEventListener('click', connectGoogleDrive);
  $('googleReconnectBtn').addEventListener('click', connectGoogleDrive);
  $('googleBackupNowBtn').addEventListener('click', manualDriveBackup);
  $('googleDisconnectBtn').addEventListener('click', disconnectGoogleDrive);

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (account && account.settings.theme === 'system') applySettingsLook();
      else if (!account) resetAuthLook();
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  if ('ResizeObserver' in window) {
    const area = $('chartArea');
    const ro = new ResizeObserver(() => {
      if (!account) return;
      const w = Math.round(area.clientWidth);
      if (w < 40 || Math.abs(w - lastChartWidth) < 3) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!account) return;
        if (Math.abs(Math.round(area.clientWidth) - lastChartWidth) >= 3) {
          hideChartTooltip();
          renderChart();
        }
      }, 120);
    });
    ro.observe(area);
  } else {
    window.addEventListener('resize', () => {
      if (!account) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (Math.abs(Math.round($('chartArea').clientWidth) - lastChartWidth) >= 3) renderChart();
      }, 150);
    });
  }
}

/* ---------- Install as an app + phone widget ---------- */
let installPrompt = null;
let appWasInstalled = false;
function appIsStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}
function appIsIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent || '');
}
function syncInstallButtons() {
  const installed = appIsStandalone() || appWasInstalled;
  $$('[data-install-app]').forEach((btn) => { btn.hidden = installed || !installPrompt; });
  const hint = $('installHint');
  if (!hint) return;
  if (installed) hint.textContent = 'Ritual is installed on this device. Open it from your home screen or app list.';
  else if (appIsIOS()) hint.textContent = 'On iPhone or iPad: tap the Share button, then "Add to Home Screen".';
  else if (installPrompt) hint.textContent = 'Open Ritual in its own window with its own icon, like a phone app. Press Install app to add it. It works offline too.';
  else hint.textContent = 'Open Ritual in its own window with its own icon, like a phone app. In Chrome or Edge, press the Install button to add it. It works offline too.';
}
async function promptInstallApp() {
  if (!installPrompt) return false;
  const evt = installPrompt;
  installPrompt = null;
  try {
    evt.prompt();
    const choice = await evt.userChoice;
    if (choice && choice.outcome === 'accepted') appWasInstalled = true;
  } catch (err) { /* ignore */ }
  syncInstallButtons();
  if (!appWasInstalled) toast('Install was not completed. You can still add the widget page to your home screen from the browser menu.', 'download');
  return true;
}
function initInstallApp() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    syncInstallButtons();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    appWasInstalled = true;
    syncInstallButtons();
    toast('Ritual is installed on this device.', 'check');
  });
  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-install-app]');
    if (!btn || btn.hidden) return;
    promptInstallApp();
  });
  syncInstallButtons();
}

/* ---------- Start screens: the 3D cube follows the pointer (one frame per move) ---------- */
function initStartPointer() {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  const items = [$('homeScreen'), $('introScreen')]
    .filter(Boolean)
    .map((screen) => ({ screen, scene: screen.querySelector('.start-scene') }))
    .filter((item) => item.scene);
  if (!items.length) return;
  let ptrX = 0;
  let ptrY = 0;
  let active = false;
  let raf = 0;
  const clamp = (v) => Math.max(-1, Math.min(1, v));
  const anyVisible = () => items.some((item) => !item.screen.hidden);
  function paintScene() {
    raf = 0;
    if (!anyVisible()) { active = false; return; }
    items.forEach(({ screen, scene }) => {
      if (screen.hidden) return;
      const rect = scene.getBoundingClientRect();
      const halfW = Math.max(rect.width / 2, 1);
      const halfH = Math.max(rect.height / 2, 1);
      const px = active ? clamp((ptrX - (rect.left + halfW)) / halfW) : 0;
      const py = active ? clamp((ptrY - (rect.top + halfH)) / halfH) : 0;
      scene.style.setProperty('--px', px.toFixed(3));
      scene.style.setProperty('--py', py.toFixed(3));
    });
  }
  function queueScene() { if (!raf) raf = requestAnimationFrame(paintScene); }
  function releasePointer() {
    if (!active || !anyVisible()) return;
    active = false;
    queueScene();
  }
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || !anyVisible()) return;
    active = true;
    ptrX = event.clientX;
    ptrY = event.clientY;
    queueScene();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', releasePointer);
  document.addEventListener('pointercancel', releasePointer);
  window.addEventListener('blur', releasePointer);
}

/* ---------- Animated cursor: a soft ring that trails the pointer ---------- */
function initCursorFx() {
  if (typeof window === 'undefined' || !document.body) return;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!fine || reduce || $('cursorFx')) return;
  const wrap = document.createElement('div');
  wrap.id = 'cursorFx';
  wrap.className = 'cursor-fx';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = '<span class="cursor-glow"></span><span class="cursor-glow cursor-glow-2"></span><span class="cursor-ring"></span><span class="cursor-dot"></span>';
  document.body.appendChild(wrap);
  const glow = wrap.querySelector('.cursor-glow');
  const glow2 = wrap.querySelector('.cursor-glow-2');
  const ring = wrap.querySelector('.cursor-ring');
  const dot = wrap.querySelector('.cursor-dot');
  const INTERACTIVE = 'a, button, summary, label, input, textarea, select, [role="button"], [data-action], .habit-check, .mini-tile, .tap-tile, .hs-item, .swatch-btn';
  let tx = -100;
  let ty = -100;
  let rx = -100;
  let ry = -100;
  let gx = -100;
  let gy = -100;
  let raf = 0;
  let seen = false;
  let lastT = 0;
  // Time-based easing: the trail feels the same on 60 Hz, 90 Hz and 120 Hz screens.
  const paint = (now) => {
    raf = 0;
    const reduced = document.documentElement.dataset.motion === 'reduced';
    const dt = lastT && now ? Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)) : 0.016;
    lastT = now || 0;
    const ease = reduced ? 1 : 1 - Math.exp(-dt * 7.2);
    const easeGlow = reduced ? 1 : 1 - Math.exp(-dt * 3.4);
    rx += (tx - rx) * ease;
    ry += (ty - ry) * ease;
    gx += (tx - gx) * easeGlow;
    gy += (ty - gy) * easeGlow;
    dot.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    ring.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
    glow.style.transform = `translate3d(${gx.toFixed(1)}px, ${gy.toFixed(1)}px, 0)`;
    glow2.style.transform = `translate3d(${((gx + rx) / 2).toFixed(1)}px, ${((gy + ry) / 2).toFixed(1)}px, 0)`;
    if (Math.abs(tx - rx) > 0.2 || Math.abs(ty - ry) > 0.2 || Math.abs(tx - gx) > 0.2 || Math.abs(ty - gy) > 0.2) {
      raf = requestAnimationFrame(paint);
    } else {
      lastT = 0;
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(paint); };
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    tx = event.clientX;
    ty = event.clientY;
    if (!seen) { seen = true; rx = tx; ry = ty; gx = tx; gy = ty; wrap.classList.add('is-on'); }
    dot.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    wrap.classList.toggle('is-hover', !!(event.target && event.target.closest && event.target.closest(INTERACTIVE)));
    kick();
  }, { passive: true });
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') return;
    wrap.classList.add('is-down');
    const rip = document.createElement('span');
    rip.className = 'cursor-ripple';
    rip.style.left = `${event.clientX}px`;
    rip.style.top = `${event.clientY}px`;
    document.body.appendChild(rip);
    setTimeout(() => rip.remove(), 620);
  }, { passive: true });
  document.addEventListener('pointerup', () => wrap.classList.remove('is-down'), { passive: true });
  document.documentElement.addEventListener('pointerleave', () => wrap.classList.remove('is-on'));
  window.addEventListener('blur', () => wrap.classList.remove('is-on', 'is-down'));
}

/* ---------- Task complete reel: a short animated clip on every check-in ---------- */
let winReelTimer = null;
let winReelRaf = 0;
function playWinReel(info) {
  const data = info || {};
  if (document.documentElement.dataset.motion === 'reduced') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const old = $('winReel');
  if (old) old.remove();
  if (winReelTimer) { clearTimeout(winReelTimer); winReelTimer = null; }
  if (winReelRaf) { cancelAnimationFrame(winReelRaf); winReelRaf = 0; }
  const perfect = Boolean(data.perfect);
  const lines = ['Nice work!', 'You showed up!', 'Small step, big win', 'Keep the streak alive', 'Momentum built'];
  const title = perfect ? 'Perfect day!' : lines[Math.floor(Math.random() * lines.length)];
  const kicker = perfect ? 'ALL HABITS DONE' : 'HABIT COMPLETE';
  const habitName = esc(data.name || 'Habit');
  const streak = Number(data.streak) || 0;
  const sub = perfect
    ? `${habitName} · every habit done today`
    : `${habitName}${streak ? ` · ${plural(streak, 'day')} streak` : ''}`;
  const pts = Number(data.points) || 0;
  const reel = document.createElement('div');
  reel.className = 'win-reel';
  reel.id = 'winReel';
  reel.setAttribute('aria-hidden', 'true');
  reel.innerHTML = `
    <canvas class="win-reel-canvas"></canvas>
    <div class="win-reel-stage">
      <div class="win-reel-badge"><svg class="icon"><use href="#i-check"></use></svg></div>
      <p class="win-reel-kicker">${kicker}</p>
      <h3 class="win-reel-title">${title}</h3>
      <p class="win-reel-sub">${sub}</p>
      ${pts > 0 ? `<span class="win-reel-points">+${pts} points</span>` : ''}
      <div class="win-reel-track"><i></i></div>
    </div>`;
  document.body.appendChild(reel);
  const canvas = reel.querySelector('canvas');
  const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
  if (ctx) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let accent = '#164af2';
    try { accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || accent; } catch (err) { /* ignore */ }
    const colors = ['#7de3ff', '#ffffff', accent, accent, '#ffd166'];
    const parts = [];
    const cx = w / 2;
    const cy = h / 2 - 24;
    const count = perfect ? 80 : 56;
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const vel = 2.4 + Math.random() * 5.6;
      parts.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * vel,
        vy: Math.sin(ang) * vel - 1.4,
        r: 1.5 + Math.random() * 2.6,
        life: 0,
        max: 36 + Math.random() * 30,
        color: colors[i % colors.length],
        spin: Math.random() * Math.PI,
        shape: i % 3 === 0
      });
    }
    const start = performance.now();
    const draw = (now) => {
      const t = now - start;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      parts.forEach((p) => {
        p.life += 1;
        if (p.life > p.max) return;
        alive = true;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.055;
        p.vx *= 0.992;
        p.vy *= 0.992;
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
        ctx.fillStyle = p.color;
        if (p.shape) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin + p.life * 0.08);
          ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2.4, p.r);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
      if (alive && t < 2100) winReelRaf = requestAnimationFrame(draw);
      else { winReelRaf = 0; canvas.remove(); }
    };
    winReelRaf = requestAnimationFrame(draw);
  }
  winReelTimer = setTimeout(() => { reel.remove(); winReelTimer = null; }, 2500);
}

/* ---------- Start ---------- */
function init() {
  buildAccentSwatches();
  bindEvents();
  initTapSounds();
  initStartPointer();
  initCursorFx();
  if (typeof initClock3d === 'function') initClock3d();
  if (typeof initPhysics === 'function') initPhysics();
  if (typeof initCloud === 'function') initCloud();
  initMiniGames();
  initHomeShowcase();
  if (typeof initAdaptive === 'function') initAdaptive();
  if (typeof initSmart === 'function') initSmart();
  if (typeof initAuto === 'function') initAuto();
  if (typeof initWeatherLook === 'function') initWeatherLook();
  registerOfflineSupport();
  initInstallApp();
  loadBackupFolder();
  accounts = loadAccounts();
  let session = null;
  try { session = localStorage.getItem(SESSION_KEY); } catch (err) { /* ignore */ }
  if (session && !accounts[session]) {
    try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
  }
  /* Home opens first. The security level then decides: stay on Home, ask for the PIN,
     ask for password + PIN, or go straight to the main page (low). */
  showHome();
  if (typeof bootSecurityGate === 'function') bootSecurityGate();
}

init();
