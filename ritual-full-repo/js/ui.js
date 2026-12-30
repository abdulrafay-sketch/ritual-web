/* Ritual — UI rendering, customization, habit editor, navigation */

function renderAll() {
  if (!account) return;
  applySettingsLook();
  renderShell();
  renderStats();
  if (typeof renderGame === 'function') renderGame();
  if (typeof renderCoach === 'function') renderCoach();
  renderAnalytics();
  renderHabits();
  if (typeof renderAdaptiveToday === 'function') renderAdaptiveToday();
  if (typeof renderAutoCard === 'function') renderAutoCard();
  if (typeof renderAlarmCard === 'function') renderAlarmCard();
  updateBackupStatus(false);
}

function greetingWord() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function renderShell() {
  const s = account.settings;
  const name = s.displayName || account.name || account.username;
  const avatar = avatarLabel(s, name);
  const today = todayDate();
  const todayK = dateKey(today);
  const st = dayStats(todayK);

  $('sidebarAvatar').textContent = avatar;
  $('topAvatar').textContent = avatar;
  $('sidebarName').textContent = name;
  $('sidebarUsername').textContent = `@${account.username}`;
  $('heroDate').textContent = longDate(today);
  $('topbarDate').textContent = longDate(today);
  if (typeof renderTopHumanAvatar === 'function') renderTopHumanAvatar();
  $('heroTitle').textContent = `${greetingWord()}, ${name}.`;

  const remaining = st.total - st.done;
  let sub;
  if (st.total === 0) sub = "Let's add your first habit and start a small, steady rhythm.";
  else if (remaining === 0) sub = 'Everything is checked off. Enjoy the rest of your day.';
  else if (st.done === 0) sub = `${plural(remaining, 'habit')} to go today. Start with the easiest one.`;
  else if (remaining === 1) sub = "Just 1 habit left today. You're almost there.";
  else sub = `${remaining} habits left today. You've already made a start.`;
  $('heroSub').textContent = sub;
  $('footerNote').textContent = (typeof googleIsConnected === 'function' && googleIsConnected() && driveReady())
    ? 'Your data is saved on this device and in your Google Drive.'
    : 'Everything stays on this device. Keep a backup you can carry with you.';
  $('habitsDateLabel').textContent = longDate(today);
}

/* Top-of-page human avatar. Its figure follows the user's height and weight. */
function humanAvatarSVG(profile) {
  const p = profile || {};
  const h = clamp(Number(p.height) || 170, 140, 210);
  const w = clamp(Number(p.weight) || 65, 40, 160);
  const bmi = w / Math.pow(h / 100, 2);
  const bulk = clamp((bmi - 17) / 14, 0, 1);
  const figH = 0.86 + clamp((h - 145) / 60, 0, 1) * 0.22;
  const shoulder = 10.5 + bulk * 6.5;
  const waist = 7.5 + bulk * 9;
  const armW = 3.6 + bulk * 1.8;
  const legW = 4.2 + bulk * 2.2;
  const hip = 5.2 + bulk * 4.2;
  const c = 28;
  const torso = `M${(c - shoulder).toFixed(1)} 29 Q${c} 25.5 ${(c + shoulder).toFixed(1)} 29 L${(c + waist).toFixed(1)} 50 Q${c} 53.5 ${(c - waist).toFixed(1)} 50 Z`;
  return `<svg viewBox="0 0 56 72" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="humanGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="var(--accent)"/>
        <stop offset="1" stop-color="#7de3ff"/>
      </linearGradient>
    </defs>
    <ellipse class="human-shadow" cx="28" cy="67.5" rx="${(shoulder + 4).toFixed(1)}" ry="3.2"/>
    <g transform="translate(28 68) scale(${figH.toFixed(3)}) translate(-28 -68)">
      <circle class="human-head-glow" cx="28" cy="14.5" r="11"/>
      <circle class="human-skin" cx="28" cy="14.5" r="6.6"/>
      <path class="human-hair" d="M21.6 13.2c.4-4.2 3-7 6.4-7s6 2.8 6.4 7c-2-1.9-4.1-2.6-6.4-2.6s-4.4.7-6.4 2.6Z"/>
      <rect class="human-skin" x="25.4" y="20.4" width="5.2" height="4.2" rx="2"/>
      <path class="human-body" d="${torso}"/>
      <path class="human-limb" stroke-width="${armW.toFixed(1)}" d="M${(c - shoulder + 1.5).toFixed(1)} 31.5 L${(c - shoulder - 3).toFixed(1)} 48M${(c + shoulder - 1.5).toFixed(1)} 31.5 L${(c + shoulder + 3).toFixed(1)} 48"/>
      <path class="human-limb" stroke-width="${legW.toFixed(1)}" d="M${(c - hip).toFixed(1)} 51 L${(c - hip - 1.2).toFixed(1)} 67M${(c + hip).toFixed(1)} 51 L${(c + hip + 1.2).toFixed(1)} 67"/>
      <path class="human-core" d="M${c} 34v11"/>
    </g>
  </svg>`;
}

function renderTopHumanAvatar() {
  const wrap = $('topHuman');
  if (!wrap || !account) return;
  const p = account.profile || sanitizeProfile(null);
  const h = Number(p.height) || 0;
  const w = Number(p.weight) || 0;
  const bmi = h >= 100 && w >= 30 ? w / Math.pow(h / 100, 2) : 0;
  const meta = `<span class="human-meta"><strong>${h ? `${h} cm` : 'Add height'}</strong><small>${w ? `${w} kg${bmi ? ` · BMI ${bmi.toFixed(1)}` : ''}` : 'Add weight'}</small></span>`;
  wrap.innerHTML = `${humanAvatarSVG(p)}${meta}`;
  const label = h && w
    ? `Your body avatar: ${h} cm, ${w} kg, BMI ${bmi.toFixed(1)}. Open the coach page.`
    : 'Your body avatar. Add height and weight on the coach page.';
  wrap.setAttribute('aria-label', label);
  wrap.title = label;
  wrap.dataset.sex = p.sex || 'other';
}

function renderStats() {
  if (!account) return;
  const today = todayDate();
  const st = dayStats(dateKey(today));
  const ps = perfectStreak();
  const week = buildPeriod('week', 0);
  const wi = buildInsights(week);
  const all = totalCheckins();
  const habitCount = account.habits.length;
  const weekAvg = wi.avg;
  const weekCount = wi.checkins;

  let streakNote;
  if (ps.todayPerfect) streakNote = ps.best > 1 ? `Today is perfect · Best run: ${plural(ps.best, 'day')}` : 'Today is a perfect day';
  else if (ps.best > 0) streakNote = `Best run: ${plural(ps.best, 'day')}`;
  else streakNote = 'Check off every habit for a perfect day';

  let weekNote;
  if (!habitCount) weekNote = 'Your week will appear here';
  else if (weekCount === 0) weekNote = 'No check-ins yet this week';
  else if (wi.trend == null) weekNote = `${plural(weekCount, 'check-in')} so far this week`;
  else weekNote = `${weekAvg}% complete · ${wi.trend > 0 ? '+' : ''}${wi.trend} pts vs last week`;

  const todayNote = st.total === 0 ? 'Add a habit to begin' : (st.done === st.total ? 'All habits checked off' : 'habits checked off today');

  $('stats').innerHTML = `
    <article class="stat-card is-primary">
      <div class="stat-top"><span class="stat-label">Today's progress</span><span class="stat-chip accent"><svg class="icon"><use href="#i-target"></use></svg></span></div>
      <div class="stat-row">
        <div class="progress-ring" style="--progress:${st.pct}%"><span>${st.pct}%</span></div>
        <div class="stat-col">
          <div class="stat-value stat-value-sm">${st.done} of ${st.total}</div>
          <div class="stat-note">${todayNote}</div>
        </div>
      </div>
    </article>
    <article class="stat-card">
      <div class="stat-top"><span class="stat-label">Perfect-day streak</span><span class="stat-chip amber"><svg class="icon"><use href="#i-flame"></use></svg></span></div>
      <div class="stat-row"><div class="stat-col">
        <div class="stat-value">${ps.current}<small>${ps.current === 1 ? 'day' : 'days'}</small></div>
        <div class="stat-note">${streakNote}</div>
      </div></div>
    </article>
    <article class="stat-card">
      <div class="stat-top"><span class="stat-label">This week</span><span class="stat-chip green"><svg class="icon"><use href="#i-chart"></use></svg></span></div>
      <div class="stat-row"><div class="stat-col">
        <div class="stat-value">${weekAvg == null ? '—' : weekAvg + '%'}</div>
        <div class="stat-note">${weekNote}</div>
        <div class="mini-bar"><i style="width:${weekAvg == null ? 0 : weekAvg}%"></i></div>
      </div></div>
    </article>
    <article class="stat-card">
      <div class="stat-top"><span class="stat-label">All check-ins</span><span class="stat-chip"><svg class="icon"><use href="#i-list"></use></svg></span></div>
      <div class="stat-row"><div class="stat-col">
        <div class="stat-value">${all}</div>
        <div class="stat-note">${habitCount ? `Across ${plural(habitCount, 'habit')}` : 'No habits yet'}</div>
      </div></div>
    </article>`;
}

function focusHabitCheck(id) {
  const btn = $$('.habit-check').find((b) => b.dataset.id === id);
  if (btn) btn.focus({ preventScroll: true });
}

function toggleHabit(id) {
  if (!account) return;
  const h = account.habits.find((x) => x.id === id);
  if (!h) return;
  const todayK = todayKey();
  if (h.createdAt > todayK) {
    toast(`"${h.name}" starts on ${h.createdAt}.`, 'calendar');
    return;
  }
  const map = account.checkins[id] || (account.checkins[id] = {});
  const next = !map[todayK];
  if (!account.game) account.game = sanitizeGame(null);
  const game = account.game;
  let pointsMsg = '';
  let donePts = 0;
  let doneStreak = 0;
  let perfectNow = false;
  if (next) {
    map[todayK] = true;
    const streak = habitStreak(id);
    const pts = taskPointsForStreak(streak);
    donePts = pts;
    doneStreak = streak;
    (game.awards[id] || (game.awards[id] = {}))[todayK] = pts;
    addGamePoints(pts);
    pointsMsg = ` +${pts} points · ${plural(streak, 'day')} streak.`;
    const st = dayStats(todayK);
    if (st.total > 0 && st.done === st.total && !game.bonus[todayK]) {
      game.bonus[todayK] = PERFECT_DAY_BONUS;
      addGamePoints(PERFECT_DAY_BONUS);
      perfectNow = true;
      pointsMsg += ` Perfect day! +${PERFECT_DAY_BONUS} bonus points.`;
    }
  } else {
    delete map[todayK];
    let lost = 0;
    const entry = game.awards[id] && game.awards[id][todayK];
    if (entry) {
      lost += entry;
      delete game.awards[id][todayK];
      if (!Object.keys(game.awards[id]).length) delete game.awards[id];
    }
    if (game.bonus[todayK]) {
      lost += game.bonus[todayK];
      delete game.bonus[todayK];
    }
    if (lost) {
      game.points = Math.max(0, game.points - lost);
      pointsMsg = ` −${lost} points.`;
    }
  }
  justChecking = id;
  renderAll();
  justChecking = null;
  commit(next ? 'check-in' : 'check-in-removed', { delay: 420 });
  toast(withBackup(`"${h.name}" ${next ? 'checked in' : 'unchecked'}.${pointsMsg}`), next ? 'trophy' : 'refresh');
  focusHabitCheck(id);
  if (typeof playSuccess === 'function') {
    if (next) {
      playSuccess();
      if (typeof playWinReel === 'function') {
        playWinReel({ name: h.name, points: donePts, streak: doneStreak, perfect: perfectNow });
      }
      speak(pointsMsg.includes('Perfect day') ? `Perfect day! ${h.name} is done.` : `${h.name} done. Plus ${donePts} points.`);
    } else {
      playPop();
      speak(`${h.name} unchecked.`);
    }
  }
}

function renderHabits() {
  if (!account) return;
  const today = todayDate();
  const todayK = dateKey(today);
  const weekStart = account.settings.weekStart;
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today, weekStart), i));
  const panel = $('habitPanel');
  const summary = $('habitSummary');
  const total = account.habits.length;
  const doneToday = dayStats(todayK).done;
  const mood = typeof moodForDay === 'function' ? moodForDay(todayK) : 'normal';
  if (typeof renderHabitMoodBar === 'function') renderHabitMoodBar();

  if (!total) {
    summary.innerHTML = '';
    panel.innerHTML = `
      <div class="habit-empty">
        <div class="habit-empty-icon"><svg class="icon"><use href="#i-leaf"></use></svg></div>
        <h3>Your first habit starts here</h3>
        <p>Start small. One habit you can repeat tomorrow is worth more than five you forget by Friday.</p>
        <button class="btn btn-primary" type="button" data-action="add-habit"><svg class="icon"><use href="#i-plus"></use></svg>Add a habit</button>
      </div>`;
    return;
  }

  const summaryPct = Math.round((doneToday / total) * 100);
  summary.innerHTML = `<span>${doneToday} of ${total} complete</span><div class="summary-bar"><i style="width:${summaryPct}%"></i></div>`;

  const headLetters = weekDays.map((d) => `<span title="${esc(shortDate(d))}">${DOW_SHORT[d.getDay()][0]}</span>`).join('');
  const rows = account.habits.map((h) => {
    const done = isDone(h.id, todayK);
    const streak = habitStreak(h.id);
    const streakText = streak > 0 ? `${streak}-day streak` : 'Start a streak';
    const adapted = mood !== 'normal';
    const displayName = typeof tierLabelFor === 'function' ? tierLabelFor(h, mood) : h.name;
    const tierTag = adapted ? ` <em class="mood-tier-tag is-${mood}">${mood === 'low' ? 'minimum' : 'bonus'}</em>` : '';
    const dots = weekDays.map((d) => {
      const key = dateKey(d);
      const dotDone = isDone(h.id, key);
      const future = key > todayK;
      const isToday = key === todayK;
      const title = `${dotDone ? 'Done' : future ? 'Upcoming' : 'Not done'} · ${shortDate(d)}`;
      return `<span class="week-dot${dotDone ? ' is-done' : ''}${isToday ? ' is-today' : ''}${future && !dotDone ? ' is-future' : ''}" title="${esc(title)}"><svg class="icon"><use href="#i-check"></use></svg></span>`;
    }).join('');
    return `
      <div class="habit-row${done ? ' is-done' : ''}" style="--habit-color:${h.color};--habit-soft:${rgba(h.color, 0.14)}">
        <span class="habit-icon" aria-hidden="true">${esc(h.emoji)}</span>
        <div class="habit-info">
          <span class="habit-name" title="${esc(adapted ? `${displayName} — ${h.name}` : h.name)}">${esc(displayName)}${tierTag}</span>
          <span class="habit-meta">${esc(goalLabel(h.target))}<span class="meta-dot"></span><span class="streak">${streakText}</span></span>
        </div>
        <div class="habit-week" aria-hidden="true">${dots}</div>
        <button class="habit-check${done ? ' is-done' : ''}${justChecking === h.id ? ' pop' : ''}" type="button" data-action="toggle-habit" data-id="${esc(h.id)}" aria-pressed="${done ? 'true' : 'false'}" aria-label="${done ? 'Uncheck' : 'Check off'} ${esc(h.name)}"><svg class="icon"><use href="#i-check"></use></svg></button>
        <button class="habit-edit" type="button" data-action="edit-habit" data-id="${esc(h.id)}" aria-label="Edit ${esc(h.name)}"><svg class="icon"><use href="#i-edit"></use></svg></button>
      </div>`;
  }).join('');

  panel.innerHTML = `
    <div class="habit-head" aria-hidden="true">
      <span></span><span>Habit</span><span class="head-week"><span class="habit-week">${headLetters}</span></span><span></span><span></span>
    </div>
    ${rows}`;
}

/* ============================================================
   Customization controls
   ============================================================ */
function buildAccentSwatches() {
  const wrap = $('accentSwatches');
  if (!wrap) return;
  wrap.innerHTML = ACCENTS.map((a) => `<button type="button" class="swatch-btn" data-accent="${a.value}" style="background:${a.value}" aria-label="${a.name} accent" title="${a.name}"><svg class="icon"><use href="#i-check"></use></svg></button>`).join('');
}

function setChipGroup(containerId, key, value) {
  $$(`#${containerId} [data-setting="${key}"]`).forEach((b) => {
    const on = String(b.dataset.value) === String(value);
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function syncSettingsControls() {
  if (!account) return;
  const s = account.settings;
  $('setAppName').value = s.appName;
  $('setDisplayName').value = s.displayName;
  $('setAvatar').value = s.avatar;
  setChipGroup('themeChips', 'theme', s.theme);
  setChipGroup('fontChips', 'font', s.font);
  setChipGroup('defaultPeriodChips', 'defaultPeriod', s.defaultPeriod);
  setChipGroup('defaultChartChips', 'defaultChart', s.defaultChart);
  setChipGroup('weekStartChips', 'weekStart', String(s.weekStart));
  setChipGroup('alignChips', 'align', s.align);
  setChipGroup('motionChips', 'motion', s.motion);
  setChipGroup('startPageChips', 'startPage', s.startPage);
  setChipGroup('genderChips', 'gender', s.gender);
  if ($('setShowcase')) $('setShowcase').checked = s.showcase;
  $$('#accentSwatches [data-accent]').forEach((b) => {
    const on = b.dataset.accent === s.accent;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('setRadius').value = String(s.radius);
  $('radiusValue').textContent = `${s.radius}px`;
  $('setCompact').checked = s.compact;
  $('setAutoDownload').checked = s.autoDownload;
  if ($('setSound')) $('setSound').checked = s.sound;
  if ($('setVoice')) $('setVoice').checked = s.voice;
  if ($('setWeather')) $('setWeather').checked = s.weatherLook;
  if ($('setNotify')) $('setNotify').checked = s.notify;
  if ($('setNotifyTime')) $('setNotifyTime').value = s.notifyTime;
  if (typeof updateNotifyStatus === 'function') updateNotifyStatus();
  if (typeof updateWeatherStatus === 'function') updateWeatherStatus();
  if (typeof updateSecuritySettingsUI === 'function') updateSecuritySettingsUI();

  const name = s.displayName || account.name || account.username;
  const avatar = avatarLabel(s, name);
  $('settingsAvatar').textContent = avatar;
  $('accountName').textContent = name;
  $('accountHandle').textContent = `@${account.username}`;
  const joined = new Date(account.createdAt);
  $('accountJoined').textContent = account.isDemo
    ? 'Demo space with sample data from the last 75 days'
    : (Number.isNaN(joined.getTime()) ? 'Local account on this browser' : `Member since ${monthYear(joined)}`);
  updateBackupStatus(false);
}

function readControlPatch(el) {
  switch (el.id) {
    case 'setAppName': return { appName: el.value };
    case 'setDisplayName': return { displayName: el.value };
    case 'setAvatar': return { avatar: el.value };
    case 'setRadius': return { radius: Number(el.value) };
    default: return {};
  }
}

function setSettings(patch, options = {}) {
  if (!account) return;
  const prevAuto = account.settings.autoDownload;
  account.settings = normalizeSettings({ ...account.settings, ...patch }, account.name);
  renderAll();
  const autoTurnedOff = prevAuto && !account.settings.autoDownload;
  if (autoTurnedOff) {
    clearTimeout(downloadTimer);
    downloadTimer = null;
    pendingDownloadReason = null;
    saveAccounts();
    routeBackupNow('auto-download-paused');
  } else if (options.live) {
    saveAccounts();
    updateBackupStatus(false);
  } else {
    commit(options.reason || 'settings-changed', {
      download: options.download !== false && account.settings.autoDownload,
      delay: options.delay == null ? 420 : options.delay
    });
  }
  if (options.sync) syncSettingsControls();
}

function handleAutoDownloadToggle(checked) {
  if (!account) return;
  if (account.settings.autoDownload === checked) { syncSettingsControls(); return; }
  if (!checked) {
    clearTimeout(downloadTimer);
    downloadTimer = null;
    pendingDownloadReason = null;
    account.settings = normalizeSettings({ ...account.settings, autoDownload: false }, account.name);
    renderAll();
    saveAccounts();
    routeBackupNow('auto-download-paused');
    syncSettingsControls();
    toast('Auto-backup paused. One last backup was saved.', 'download');
  } else {
    account.settings = normalizeSettings({ ...account.settings, autoDownload: true }, account.name);
    renderAll();
    syncSettingsControls();
    commit('auto-download-on', { delay: 200 });
    toast(googleIsConnected() && driveReady()
      ? 'Auto-backup is on. Every change will save to Google Drive.'
      : 'Auto-backup is on. Every change will download a backup.', 'download');
  }
}

function handleDrawerClick(event) {
  if (!account) return;
  const accentBtn = event.target.closest('[data-accent]');
  if (accentBtn) {
    const accent = accentBtn.dataset.accent;
    if (accent !== account.settings.accent) setSettings({ accent }, { reason: 'accent-changed', delay: 330, sync: true });
    else syncSettingsControls();
    return;
  }
      const chip = event.target.closest('[data-setting]');
    if (chip) {
      const key = chip.dataset.setting;
      let value = chip.dataset.value;
      if (key === 'theme' && value === 'system') {
        const ok = window.confirm('Allow Ritual to match your device theme (light or dark)?');
        if (!ok) { syncSettingsControls(); return; }
      }
    if (key === 'weekStart') value = Number(value);
    if (account.settings[key] === value) { syncSettingsControls(); return; }
    const patch = { [key]: value };
    if (key === 'gender') {
      const target = value === 'auto' ? (account.profile && account.profile.sex) : value;
      const def = target === 'male' ? '#164af2' : (target === 'female' ? '#c9527c' : '');
      const cur = account.settings.accent;
      if (def && cur !== def && (cur === '#164af2' || cur === '#c9527c')) patch.accent = def;
    }
    setSettings(patch, { reason: `${key}-changed`, delay: 330, sync: true });
  }
}

function handleSettingsInput(event) {
  if (!account) return;
  const el = event.target;
  if (!['setAppName', 'setDisplayName', 'setAvatar', 'setRadius'].includes(el.id)) return;
  setSettings(readControlPatch(el), { live: true, sync: false });
}

function handleSettingsChange(event) {
  if (!account) return;
  const el = event.target;
  if (el.id === 'setCompact') {
    setSettings({ compact: el.checked }, { reason: 'layout-changed', delay: 160, sync: true });
  } else if (el.id === 'setShowcase') {
    setSettings({ showcase: el.checked }, { reason: 'home-highlights-changed', delay: 160, sync: true });
  } else if (el.id === 'setSound') {
    setSettings({ sound: el.checked }, { reason: 'sound-changed', delay: 160, sync: true });
    if (el.checked) playSuccess();
  } else if (el.id === 'setVoice') {
    setSettings({ voice: el.checked }, { reason: 'voice-changed', delay: 160, sync: true });
    if (el.checked) speak('Voice feedback is on.');
    else stopSpeech();
  } else if (el.id === 'setWeather') {
    setSettings({ weatherLook: el.checked }, { reason: 'weather-look-changed', delay: 160, sync: true });
    if (typeof onWeatherToggle === 'function') onWeatherToggle(el.checked);
  } else if (el.id === 'setNotify') {
    setSettings({ notify: el.checked }, { reason: 'reminder-changed', delay: 160, sync: true });
    if (typeof enableReminders === 'function') enableReminders(el.checked);
  } else if (el.id === 'setNotifyTime') {
    if (!/^\d{2}:\d{2}$/.test(el.value)) return;
    setSettings({ notifyTime: el.value }, { reason: 'reminder-time-changed', delay: 180, sync: true });
    if (typeof updateNotifyStatus === 'function') updateNotifyStatus();
    toast(`Reminder time set to ${el.value}.`, 'bell');
  } else if (el.id === 'setAutoDownload') {
    handleAutoDownloadToggle(el.checked);
  } else if (['setAppName', 'setDisplayName', 'setAvatar', 'setRadius'].includes(el.id)) {
    setSettings(readControlPatch(el), { reason: 'settings-changed', delay: 180, sync: true });
  }
}

function resetCustomization() {
  if (!account) return;
  account.settings = normalizeSettings({}, account.name);
  view = { period: account.settings.defaultPeriod, chartType: account.settings.defaultChart, offset: 0 };
  renderAll();
  syncSettingsControls();
  commit('customization-reset', { delay: 300 });
  toast(withBackup('Customization reset to defaults.'), 'refresh');
}

/* ============================================================
   Settings drawer + mobile sidebar
   ============================================================ */
function openSettings(targetId = '') {
  if (!account) return;
  closeSidebar();
  if (typeof clearGoogleError === 'function') clearGoogleError();
  if (typeof preloadGoogleScript === 'function') preloadGoogleScript();
  syncSettingsControls();
  clearTimeout(drawerCloseTimer);
  const drawer = $('settingsDrawer');
  const backdrop = $('drawerBackdrop');
  const body = drawer.querySelector('.drawer-body');
  drawer.hidden = false;
  backdrop.hidden = false;
  drawer.setAttribute('aria-hidden', 'false');
  body.scrollTop = 0;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    drawer.classList.add('is-open');
    backdrop.classList.add('is-open');
  });
  if (targetId) {
    setTimeout(() => {
      const target = $(targetId);
      if (!target) return;
      body.scrollTop = Math.max(0, target.offsetTop - body.offsetTop - 8);
    }, 80);
  } else {
    setTimeout(() => {
      const closeBtn = drawer.querySelector('.drawer-head .icon-btn');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }, 90);
  }
}

function hideSettingsInstant() {
  clearTimeout(drawerCloseTimer);
  const drawer = $('settingsDrawer');
  const backdrop = $('drawerBackdrop');
  if (drawer) { drawer.classList.remove('is-open'); drawer.hidden = true; drawer.setAttribute('aria-hidden', 'true'); }
  if (backdrop) { backdrop.classList.remove('is-open'); backdrop.hidden = true; }
}

function closeSettings() {
  const drawer = $('settingsDrawer');
  const backdrop = $('drawerBackdrop');
  if (!drawer || drawer.hidden) return;
  drawer.classList.remove('is-open');
  backdrop.classList.remove('is-open');
  const modal = $('habitModal');
  document.body.style.overflow = modal && !modal.hidden ? 'hidden' : '';
  clearTimeout(drawerCloseTimer);
  drawerCloseTimer = setTimeout(() => {
    if (!drawer.classList.contains('is-open')) {
      drawer.hidden = true;
      backdrop.hidden = true;
      drawer.setAttribute('aria-hidden', 'true');
    }
  }, 300);
}

function openSidebar() {
  $('sidebar').classList.add('is-open');
  $('sidebarScrim').classList.add('is-open');
}
function closeSidebar() {
  $('sidebar').classList.remove('is-open');
  $('sidebarScrim').classList.remove('is-open');
}
function setActiveNav(id) {
  $$('.nav-link[data-scroll]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.scroll === id);
    if (b.dataset.scroll === id) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}

/* Each sidebar option is its own page. */
const APP_PAGE_TITLES = { today: '☀️ Today', analytics: '📊 Analysis', games: '🎮 Games', habitsSection: '✅ My habits', coach: '🤖 Coach' };
const APP_PAGE_IDS = { today: 'pageToday', analytics: 'pageAnalytics', games: 'pageGames', habitsSection: 'pageHabits', coach: 'pageCoach' };

function showAppPage(id) {
  const page = APP_PAGE_TITLES[id] ? id : 'today';
  const swap = () => {
    $$('.app-page').forEach((el) => { el.hidden = true; });
    const target = $(APP_PAGE_IDS[page]);
    if (target) target.hidden = false;
    const title = $('topbarTitle');
    if (title) title.textContent = APP_PAGE_TITLES[page];
    setActiveNav(page);
    try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (err) { window.scrollTo(0, 0); }
    if (page === 'analytics') renderAnalytics();
    if (page === 'games' && typeof renderGame === 'function') renderGame();
  };
  const shell = $('appShell');
  const reduce = document.documentElement.dataset.motion === 'reduced'
    || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const canViewTransition = typeof document.startViewTransition === 'function'
    && !document.hidden && !reduce && shell && !shell.hidden && document.querySelector('.app-page:not([hidden])');
  if (canViewTransition) {
    try {
      const vt = document.startViewTransition(swap);
      if (vt) {
        ['finished', 'ready', 'updateCallbackDone'].forEach((key) => {
          if (vt[key] && vt[key].catch) vt[key].catch(() => {});
        });
      }
      return;
    } catch (err) { /* fall back to a normal swap */ }
  }
  swap();
}

/* ============================================================
   Habit editor modal
   ============================================================ */
function renderHabitPickers() {
  const state = habitModalState;
  $('emojiGrid').innerHTML = EMOJIS.map((e) => {
    const on = !state.custom && state.emoji === e;
    return `<button type="button" class="emoji-btn${on ? ' is-active' : ''}" data-emoji="${esc(e)}" aria-label="Use ${esc(e)}" aria-pressed="${on ? 'true' : 'false'}">${e}</button>`;
  }).join('');
  $('colorGrid').innerHTML = HABIT_COLORS.map((c) => {
    const on = state.color === c;
    return `<button type="button" class="swatch-btn color-swatch${on ? ' is-active' : ''}" data-color="${c}" style="background:${c}" aria-label="Use color ${c}" aria-pressed="${on ? 'true' : 'false'}"><svg class="icon"><use href="#i-check"></use></svg></button>`;
  }).join('');
}

function updateHabitPreview() {
  const state = habitModalState;
  const name = $('habitName').value.trim() || 'Your new habit';
  const target = Number($('habitTarget').value) || 7;
  const emoji = state.emoji || '✨';
  $('habitPreview').innerHTML = `
    <span class="habit-icon" style="--habit-soft:${rgba(state.color, 0.16)}" aria-hidden="true">${esc(emoji)}</span>
    <div><strong>${esc(name)}</strong><span>${esc(goalLabel(target))}</span></div>`;
}

function openHabitModal(habitId = null) {
  if (!account) return;
  const existing = habitId ? account.habits.find((h) => h.id === habitId) : null;
  lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  if (existing) {
    habitModalState = { id: existing.id, emoji: existing.emoji, color: existing.color, custom: !EMOJIS.includes(existing.emoji) };
    $('habitModalEyebrow').textContent = 'EDIT HABIT';
    $('habitModalTitle').textContent = 'Tune this habit.';
    $('habitSubmitBtn').textContent = 'Save changes';
    $('habitDeleteBtn').hidden = false;
    $('habitName').value = existing.name;
    $('habitTarget').value = String(existing.target);
    $('habitEmojiCustom').value = habitModalState.custom ? existing.emoji : '';
    const tierDef = (account.tiers && account.tiers[existing.id]) || {};
    if ($('habitLowTier')) $('habitLowTier').value = tierDef.low || '';
    if ($('habitHighTier')) $('habitHighTier').value = tierDef.high || '';
  } else {
    habitModalState = { id: null, emoji: EMOJIS[0], color: HABIT_COLORS[0], custom: false };
    $('habitModalEyebrow').textContent = 'NEW HABIT';
    $('habitModalTitle').textContent = 'What do you want to build?';
    $('habitSubmitBtn').textContent = 'Add habit';
    $('habitDeleteBtn').hidden = true;
    $('habitName').value = '';
    $('habitTarget').value = '7';
    $('habitEmojiCustom').value = '';
    if ($('habitLowTier')) $('habitLowTier').value = '';
    if ($('habitHighTier')) $('habitHighTier').value = '';
  }
  $('habitError').hidden = true;
  renderHabitPickers();
  updateHabitPreview();
  $('habitModal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    if (!$('habitModal').hidden) $('habitName').focus();
  }, 40);
}

function closeHabitModal(skipFocus = false) {
  const modal = $('habitModal');
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  document.body.style.overflow = $('settingsDrawer').hidden ? '' : 'hidden';
  if (!skipFocus && lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)) {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  }
  lastFocusedBeforeModal = null;
}

function closeHabitModalInstant() {
  const modal = $('habitModal');
  if (modal) modal.hidden = true;
  lastFocusedBeforeModal = null;
}

function saveHabit(event) {
  event.preventDefault();
  if (!account) return;
  const name = $('habitName').value.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) {
    const err = $('habitError');
    err.textContent = 'Give your habit a name first.';
    err.hidden = false;
    $('habitName').focus();
    return;
  }
  const emoji = (habitModalState.emoji || '✨').trim().slice(0, 8) || '✨';
  const color = HABIT_COLORS.includes(habitModalState.color) ? habitModalState.color : HABIT_COLORS[0];
  const target = clamp(Number($('habitTarget').value) || 7, 1, 7);
  let added = false;

  let habitId = habitModalState.id;
  if (habitModalState.id) {
    const h = account.habits.find((x) => x.id === habitModalState.id);
    if (!h) { closeHabitModal(true); return; }
    h.name = name; h.emoji = emoji; h.color = color; h.target = target;
  } else {
    const id = newId('h');
    habitId = id;
    account.habits.push({ id, name, emoji, color, target, createdAt: todayKey(), order: account.habits.length });
    account.checkins[id] = {};
    added = true;
  }
  if (!account.tiers || typeof account.tiers !== 'object') account.tiers = {};
  const lowTier = $('habitLowTier') ? $('habitLowTier').value.trim().slice(0, 60) : '';
  const highTier = $('habitHighTier') ? $('habitHighTier').value.trim().slice(0, 60) : '';
  if (lowTier || highTier) account.tiers[habitId] = { low: lowTier, high: highTier };
  else delete account.tiers[habitId];
  closeHabitModal(true);
  renderAll();
  commit(added ? 'habit-added' : 'habit-updated', { delay: 300 });
  toast(withBackup(added ? `"${name}" added.` : `"${name}" updated.`), added ? 'plus' : 'edit');
  if (added) {
    setTimeout(() => {
      const targetEl = $('habitsSection');
      if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }
}

function deleteHabitFromModal() {
  if (!account || !habitModalState.id) return;
  const h = account.habits.find((x) => x.id === habitModalState.id);
  if (!h) return;
  const ok = window.confirm(`Delete "${h.name}"? Its check-in history will also be removed.`);
  if (!ok) return;
  account.habits = account.habits.filter((x) => x.id !== h.id);
  delete account.checkins[h.id];
  if (account.tiers) delete account.tiers[h.id];
  closeHabitModal(true);
  renderAll();
  commit('habit-deleted', { delay: 300 });
  toast(withBackup(`"${h.name}" deleted.`), 'trash');
}
