/* Ritual — automations (auto check-in with permission) and daily reminders */

const AUTO_CHECK_MS = 20000;
const NOTIFY_KEY = 'ritual.notify.v1';
let autoTimer = null;
let autoBound = false;

/* ---------- Automations ---------- */
function autoHabitFor(rule) {
  if (!account || !rule) return null;
  return account.habits.find((h) => h.id === rule.habitId) || null;
}

function renderAutoCard() {
  const wrap = $('autoCard');
  if (!wrap) return;
  if (!account) { wrap.innerHTML = ''; return; }
  if (!Array.isArray(account.automations)) account.automations = [];
  const rules = account.automations;
  const options = account.habits.map((h) => `<option value="${esc(h.id)}">${esc(h.emoji)} ${esc(h.name)}</option>`).join('');
  const rows = rules.map((r) => {
    const h = autoHabitFor(r);
    if (!h) return '';
    const status = r.permitted
      ? `<button class="auto-pill is-ok" type="button" data-auto-act="unpermit" data-id="${esc(r.id)}" title="Press to take back permission"><svg class="icon"><use href="#i-shield"></use></svg>Allowed</button>`
      : `<button class="btn btn-soft btn-small auto-allow" type="button" data-auto-act="permit" data-id="${esc(r.id)}">Allow</button>`;
    return `<div class="auto-rule${r.enabled && r.permitted ? ' is-on' : ''}">
      <span class="habit-icon" style="--habit-soft:${rgba(h.color, 0.16)}" aria-hidden="true">${esc(h.emoji)}</span>
      <div class="auto-rule-info">
        <strong>${esc(h.name)}</strong>
        <span>Every day at ${esc(r.time)} · ${r.permitted ? 'your permission given' : 'waiting for your OK'}</span>
      </div>
      ${status}
      <label class="switch auto-switch" title="Turn this rule on or off">
        <input type="checkbox" data-auto-act="toggle" data-id="${esc(r.id)}"${r.enabled ? ' checked' : ''} aria-label="Rule for ${esc(h.name)}">
        <span class="switch-track"></span>
      </label>
      <button class="habit-edit" type="button" data-auto-act="delete" data-id="${esc(r.id)}" aria-label="Delete rule for ${esc(h.name)}"><svg class="icon"><use href="#i-trash"></use></svg></button>
    </div>`;
  }).join('');

  const formHtml = account.habits.length
    ? `<form class="auto-form" id="autoForm" novalidate>
        <label class="field field-tight"><span>Habit</span><select class="text-input select-input" id="autoHabit">${options}</select></label>
        <label class="field field-tight"><span>Time</span><input class="text-input" id="autoTime" type="time" value="20:00"></label>
        <label class="check-row auto-perm"><input id="autoPermit" type="checkbox"><span class="check-box"><svg class="icon"><use href="#i-check"></use></svg></span><span>I allow Ritual to check this habit in for me</span></label>
        <button class="btn btn-primary btn-small auto-add" type="submit"><svg class="icon"><use href="#i-bolt"></use></svg>Add rule</button>
      </form>`
    : '<p class="auto-empty">Add a habit first. Then you can make an auto check-in rule for it.</p>';

  wrap.innerHTML = `
    <div class="auto-head">
      <div>
        <p class="eyebrow">AUTOMATION</p>
        <h2>Auto check-ins</h2>
        <p class="panel-sub">Ritual can check off a habit for you at a set time. A rule runs only after you allow it.</p>
      </div>
      <span class="auto-badge"><svg class="icon"><use href="#i-shield"></use></svg>You stay in control</span>
    </div>
    ${formHtml}
    ${rules.length ? `<div class="auto-list">${rows}</div>` : '<p class="auto-empty">No rules yet. Pick a habit and a time, give your OK, and Ritual will check it in while the app is open.</p>'}`;
  if (typeof updateNotifyStatus === 'function') updateNotifyStatus();
}

function addAutoRule() {
  if (!account) return;
  const habitId = $('autoHabit') ? $('autoHabit').value : '';
  const timeVal = $('autoTime') ? $('autoTime').value : '';
  const time = /^\d{2}:\d{2}$/.test(timeVal) ? timeVal : '20:00';
  const permit = $('autoPermit') ? $('autoPermit').checked : false;
  const h = account.habits.find((x) => x.id === habitId);
  if (!h) return;
  if (!Array.isArray(account.automations)) account.automations = [];
  if (account.automations.some((r) => r.habitId === habitId && r.time === time)) {
    toast('That rule already exists.', 'bolt');
    return;
  }
  if (account.automations.length >= 12) {
    toast('You can keep up to 12 rules.', 'x');
    return;
  }
  account.automations.push({ id: newId('a'), habitId, time, enabled: true, permitted: permit, lastRun: '' });
  saveAccounts();
  renderAutoCard();
  commit('automation-added', { delay: 300 });
  if (permit) {
    toast(`Rule added. Ritual may check "${h.name}" in at ${time}.`, 'bolt');
    if (typeof speak === 'function') speak(`Auto check-in allowed for ${h.name} at ${time}.`);
    setTimeout(() => { if (account) runAutomations(); }, 350);
  } else {
    toast(`Rule saved for ${time}. Press Allow to give permission.`, 'shield');
  }
}

function setAutoRule(id, patch) {
  if (!account || !Array.isArray(account.automations)) return;
  const rule = account.automations.find((r) => r.id === id);
  if (!rule) return;
  const h = autoHabitFor(rule);
  const wasPermitted = rule.permitted;
  Object.assign(rule, patch);
  saveAccounts();
  renderAutoCard();
  commit('automation-updated', { delay: 300 });
  if (!wasPermitted && rule.permitted) {
    toast(`Permission given. Ritual may check "${h ? h.name : 'your habit'}" in at ${rule.time}.`, 'shield');
    if (typeof speak === 'function') speak('Permission given for auto check-in.');
    if (rule.enabled) setTimeout(() => { if (account) runAutomations(); }, 300);
  } else if (wasPermitted && !rule.permitted) {
    toast('Permission taken back. This rule will not run.', 'shield');
  }
}

function deleteAutoRule(id) {
  if (!account || !Array.isArray(account.automations)) return;
  const before = account.automations.length;
  account.automations = account.automations.filter((r) => r.id !== id);
  if (account.automations.length === before) return;
  saveAccounts();
  renderAutoCard();
  commit('automation-removed', { delay: 300 });
  toast('Rule removed.', 'trash');
}

/* Runs allowed rules whose time has come. Each rule runs once per day. */
function runAutomations() {
  if (!account || !Array.isArray(account.automations) || !account.automations.length) return;
  const now = new Date();
  const nowHM = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const todayK = todayKey();
  let changed = false;
  account.automations.slice().forEach((rule) => {
    if (!rule.enabled || !rule.permitted) return;
    if (rule.lastRun === todayK) return;
    if (nowHM < rule.time) return;
    const h = autoHabitFor(rule);
    rule.lastRun = todayK;
    changed = true;
    if (!h) return;
    if (isDone(h.id, todayK)) return;
    const name = h.name;
    const time = rule.time;
    if (typeof toggleHabit === 'function') toggleHabit(h.id);
    setTimeout(() => {
      if (!account) return;
      toast(`Auto check-in: "${name}" at ${time}.`, 'bolt');
      if (account.settings.notify && typeof sendAppNotification === 'function') {
        sendAppNotification('Ritual auto check-in', `"${name}" was checked off for you.`);
      }
    }, 600);
  });
  if (changed && account) saveAccounts();
}

function onEnterAuto() {
  if (!account) return;
  account.automations = sanitizeAutomations(account.automations, account.habits);
  renderAutoCard();
  updateNotifyStatus();
  setTimeout(() => {
    if (!account) return;
    runAutomations();
    runReminderCheck();
    runAlarms();
  }, 900);
}

/* ---------- Alarms ---------- */
let alarmTickTimer = null;
let alarmRingingId = null;
let alarmAutoStop = null;

function alarmById(id) {
  if (!account || !Array.isArray(account.alarms)) return null;
  return account.alarms.find((a) => a.id === id) || null;
}
function alarmTimeText(time) {
  const parts = String(time || '07:00').split(':').map(Number);
  const d = new Date();
  d.setHours(parts[0] || 0, parts[1] || 0, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
function alarmHM(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function nextAlarmLabel() {
  if (!account || !Array.isArray(account.alarms)) return '';
  const on = account.alarms.filter((a) => a.enabled);
  if (!on.length) return 'No alarm is on. Add a time and a label, then turn it on.';
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let best = null;
  on.forEach((a) => {
    const parts = a.time.split(':').map(Number);
    let diff = parts[0] * 60 + parts[1] - nowMin;
    if (diff < 0) diff += 1440;
    if (!best || diff < best.diff) best = { diff, alarm: a };
  });
  if (!best) return '';
  const hours = Math.floor(best.diff / 60);
  const mins = best.diff % 60;
  const wait = best.diff === 0 ? 'now' : (hours ? `${hours} h ${mins} min` : `${mins} min`);
  return `Next alarm: ${alarmTimeText(best.alarm.time)} in ${wait}. Alarms ring while this app is open.`;
}
function updateAlarmNext() {
  const el = $('alarmNext');
  if (el) el.textContent = nextAlarmLabel();
}
function renderAlarmCard() {
  const wrap = $('alarmCard');
  if (!wrap) return;
  if (!account) { wrap.innerHTML = ''; return; }
  if (!Array.isArray(account.alarms)) account.alarms = [];
  const alarms = account.alarms;
  const base = new Date(Date.now() + 3600000);
  const rounded = Math.ceil(base.getMinutes() / 5) * 5;
  const def = new Date(base.getFullYear(), base.getMonth(), base.getDate(), base.getHours() + (rounded >= 60 ? 1 : 0), rounded >= 60 ? 0 : rounded, 0, 0);
  const defTime = alarmHM(def);
  const rows = alarms.map((a) => `<div class="auto-rule alarm-item${a.enabled ? ' is-on' : ''}" data-id="${esc(a.id)}">
      <span class="alarm-ico" aria-hidden="true"><svg class="icon"><use href="#i-bell"></use></svg></span>
      <div class="auto-rule-info">
        <strong class="alarm-time">${esc(alarmTimeText(a.time))}</strong>
        <span>${esc(a.label)} · ${a.enabled ? (a.snoozeUntil ? 'Snoozed 5 min' : 'Every day') : 'Off'}</span>
      </div>
      <label class="switch auto-switch" title="Turn this alarm on or off">
        <input type="checkbox" data-alarm-act="toggle" data-id="${esc(a.id)}"${a.enabled ? ' checked' : ''} aria-label="Alarm ${esc(a.time)} ${esc(a.label)}">
        <span class="switch-track"></span>
      </label>
      <button class="habit-edit" type="button" data-alarm-act="delete" data-id="${esc(a.id)}" aria-label="Delete alarm ${esc(a.time)}"><svg class="icon"><use href="#i-trash"></use></svg></button>
    </div>`).join('');
  const onCount = alarms.filter((a) => a.enabled).length;
  wrap.innerHTML = `
    <div class="auto-head">
      <div>
        <p class="eyebrow">ALARMS</p>
        <h2>Wake up on time</h2>
        <p class="panel-sub">Set an alarm with a sound, a vibration, and a spoken label. Alarms ring while this app is open.</p>
      </div>
      <span class="auto-badge"><svg class="icon"><use href="#i-clock"></use></svg>${onCount ? `${plural(onCount, 'alarm')} on` : 'No alarms on'}</span>
    </div>
    <form class="auto-form alarm-form" id="alarmForm" novalidate>
      <label class="field field-tight"><span>Time</span><input class="text-input" id="alarmTime" type="time" value="${defTime}"></label>
      <label class="field field-tight"><span>Label</span><input class="text-input" id="alarmLabel" type="text" maxlength="40" placeholder="e.g. Wake up" autocomplete="off"></label>
      <button class="btn btn-primary btn-small auto-add" type="submit"><svg class="icon"><use href="#i-plus"></use></svg>Add alarm</button>
    </form>
    ${alarms.length ? `<div class="auto-list alarm-list">${rows}</div>` : '<p class="auto-empty">No alarms yet. Pick a time and a short label, then press Add alarm.</p>'}
    <p class="alarm-next" id="alarmNext">${esc(nextAlarmLabel())}</p>`;
}
function addAlarm() {
  if (!account) return;
  const time = $('alarmTime') ? $('alarmTime').value : '';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { toast('Pick a valid alarm time.', 'clock'); return; }
  const label = ($('alarmLabel') ? $('alarmLabel').value : '').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Alarm';
  if (!Array.isArray(account.alarms)) account.alarms = [];
  if (account.alarms.some((a) => a.time === time && a.label.toLowerCase() === label.toLowerCase())) {
    toast('That alarm already exists.', 'bell');
    return;
  }
  if (account.alarms.length >= 12) { toast('You can keep up to 12 alarms.', 'x'); return; }
  account.alarms.push({ id: newId('al'), time, label, enabled: true, lastRing: '', snoozeUntil: 0 });
  account.alarms = sanitizeAlarms(account.alarms);
  saveAccounts();
  renderAlarmCard();
  commit('alarm-added', { delay: 300 });
  toast(`Alarm set for ${alarmTimeText(time)}. ${label}.`, 'bell');
  if (typeof speak === 'function') speak(`Alarm set for ${alarmTimeText(time)}.`);
  runAlarms();
}
function setAlarm(id, patch) {
  const alarm = alarmById(id);
  if (!alarm) return;
  Object.assign(alarm, patch);
  saveAccounts();
  renderAlarmCard();
  commit('alarm-updated', { delay: 300 });
  if (alarm.enabled && patch.enabled !== false && (patch.lastRing === '' || patch.snoozeUntil === 0)) runAlarms();
}
function deleteAlarm(id) {
  if (!account || !Array.isArray(account.alarms)) return;
  const before = account.alarms.length;
  account.alarms = account.alarms.filter((a) => a.id !== id);
  if (account.alarms.length === before) return;
  if (alarmRingingId === id) closeAlarmRing(false);
  saveAccounts();
  renderAlarmCard();
  commit('alarm-removed', { delay: 300 });
  toast('Alarm removed.', 'trash');
}
function closeAlarmRing(byUser) {
  if (alarmAutoStop) { clearTimeout(alarmAutoStop); alarmAutoStop = null; }
  const el = $('alarmRing');
  if (el) el.remove();
  if (alarmRingingId) {
    if (typeof stopAlarmPattern === 'function') stopAlarmPattern();
    alarmRingingId = null;
  }
  if (byUser && account) saveAccounts();
  updateAlarmNext();
}
function snoozeAlarm(id) {
  const alarm = alarmById(id);
  if (alarm) {
    alarm.snoozeUntil = Date.now() + 5 * 60 * 1000;
    saveAccounts();
  }
  closeAlarmRing(false);
  if (alarm) {
    toast(`Alarm snoozed for 5 minutes. Next ring at ${alarmTimeText(alarmHM(new Date(alarm.snoozeUntil)))}.`, 'clock');
    renderAlarmCard();
  }
}
function showAlarmRing(alarm) {
  closeAlarmRing(false);
  alarmRingingId = alarm.id;
  const out = document.createElement('div');
  out.className = 'alarm-ring';
  out.id = 'alarmRing';
  out.setAttribute('role', 'alertdialog');
  out.setAttribute('aria-modal', 'true');
  out.setAttribute('aria-label', `Alarm: ${alarm.label}`);
  out.innerHTML = `
    <div class="alarm-ring-wave" aria-hidden="true"></div>
    <div class="alarm-ring-card">
      <span class="alarm-ring-ico" aria-hidden="true"><svg class="icon"><use href="#i-bell"></use></svg></span>
      <p class="eyebrow">ALARM</p>
      <p class="alarm-ring-time">${esc(alarmTimeText(alarm.time))}</p>
      <h3 class="alarm-ring-label">${esc(alarm.label)}</h3>
      <div class="alarm-ring-actions">
        <button class="btn btn-soft" type="button" data-alarm-act="snooze" data-id="${esc(alarm.id)}"><svg class="icon"><use href="#i-clock"></use></svg>Snooze 5 min</button>
        <button class="btn btn-primary" type="button" data-alarm-act="stop" data-id="${esc(alarm.id)}"><svg class="icon"><use href="#i-check"></use></svg>Stop</button>
      </div>
    </div>`;
  document.body.appendChild(out);
  if (typeof playAlarmPattern === 'function') playAlarmPattern();
  try { if (navigator.vibrate) navigator.vibrate([320, 160, 320, 160, 320]); } catch (err) { /* ignore */ }
  const body = `It is ${alarmTimeText(alarm.time)}. ${alarm.label}.`;
  if (typeof sendAppNotification === 'function') sendAppNotification('Ritual alarm', body);
  else {
    toast(body, 'bell');
    if (typeof speak === 'function') speak(body);
  }
  alarmAutoStop = setTimeout(() => { closeAlarmRing(false); }, 120000);
  const stopBtn = out.querySelector('[data-alarm-act="stop"]');
  if (stopBtn) stopBtn.focus({ preventScroll: true });
}
function runAlarms() {
  if (!account || !Array.isArray(account.alarms) || !account.alarms.length) return;
  if (alarmRingingId || $('alarmRing')) return;
  const now = new Date();
  const nowHM = alarmHM(now);
  const todayK = todayKey();
  let changed = false;
  for (let i = 0; i < account.alarms.length; i += 1) {
    const a = account.alarms[i];
    if (!a || !a.enabled) continue;
    if (a.snoozeUntil && Date.now() >= a.snoozeUntil) {
      a.snoozeUntil = 0;
      changed = true;
      saveAccounts();
      showAlarmRing(a);
      break;
    }
    if (a.time !== nowHM || a.lastRing === todayK) continue;
    a.lastRing = todayK;
    a.snoozeUntil = 0;
    changed = true;
    saveAccounts();
    showAlarmRing(a);
    break;
  }
  if (changed) updateAlarmNext();
}

/* ---------- Notifications ---------- */
function notifyPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

function readNotifyState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(NOTIFY_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) { return {}; }
}

function writeNotifyState(state) {
  try { localStorage.setItem(NOTIFY_KEY, JSON.stringify(state)); } catch (err) { /* ignore */ }
}

async function requestNotifyPermission(showToast) {
  const p = notifyPermission();
  if (p === 'unsupported') {
    if (showToast) toast('This browser has no system alerts. Reminders still show inside the app.', 'bell');
    updateNotifyStatus();
    return false;
  }
  if (p === 'granted') {
    if (showToast) toast('Browser alerts are allowed.', 'check');
    updateNotifyStatus();
    return true;
  }
  if (p === 'denied') {
    if (showToast) toast('Browser alerts are blocked here. Ritual will remind you inside the app.', 'bell');
    updateNotifyStatus();
    return false;
  }
  try {
    const res = await window.Notification.requestPermission();
    updateNotifyStatus();
    if (showToast) toast(res === 'granted' ? 'Browser alerts are on.' : 'No browser alerts. Ritual will remind you inside the app.', 'bell');
    return res === 'granted';
  } catch (err) {
    updateNotifyStatus();
    return false;
  }
}

function sendAppNotification(title, body) {
  let shown = false;
  if (notifyPermission() === 'granted') {
    try {
      const n = new window.Notification(title, {
        body,
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        tag: 'ritual-daily'
      });
      n.onclick = () => { try { window.focus(); } catch (err) { /* ignore */ } n.close(); };
      shown = true;
    } catch (err) { shown = false; }
  }
  toast(`${title}: ${body}`, 'bell');
  if (typeof playPop === 'function') playPop();
  if (typeof speak === 'function') speak(body);
  return shown;
}

function runReminderCheck() {
  if (!account || !account.settings || !account.settings.notify) return;
  const time = account.settings.notifyTime || '09:00';
  const now = new Date();
  const nowHM = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  if (nowHM < time) return;
  const todayK = todayKey();
  const state = readNotifyState();
  if (state.user === account.username && state.last === todayK) return;
  writeNotifyState({ user: account.username, last: todayK });
  const st = dayStats(todayK);
  const left = st.total - st.done;
  if (st.total === 0 || left <= 0) return;
  sendAppNotification('Ritual reminder', `You have ${left} of ${st.total} ${st.total === 1 ? 'habit' : 'habits'} left today.`);
}

async function enableReminders(on) {
  if (!account) return;
  if (on) {
    const p = notifyPermission();
    if (p === 'default') await requestNotifyPermission(false);
    toast(`Daily reminder set for ${account.settings.notifyTime}.`, 'bell');
    if (typeof speak === 'function') speak('Daily reminder is on.');
    runReminderCheck();
  } else {
    toast('Daily reminder is off.', 'bell');
  }
  updateNotifyStatus();
  if (typeof syncSettingsControls === 'function') syncSettingsControls();
}

function updateNotifyStatus() {
  const el = $('notifyStatus');
  if (!el) return;
  const on = Boolean(account && account.settings && account.settings.notify);
  const time = account && account.settings ? (account.settings.notifyTime || '09:00') : '09:00';
  if (!on) { el.textContent = 'Daily reminder is off.'; return; }
  const perm = notifyPermission();
  if (perm === 'granted') el.textContent = `On. A reminder comes at ${time} if habits are left. Browser alerts are allowed.`;
  else if (perm === 'denied') el.textContent = `On. A reminder comes at ${time} inside the app. Browser alerts are blocked in this browser.`;
  else if (perm === 'unsupported') el.textContent = `On. A reminder comes at ${time} inside the app. This browser has no system alerts.`;
  else el.textContent = `On. A reminder comes at ${time} inside the app. Press "Allow browser alerts" for desktop alerts.`;
}

function testNotification() {
  if (!account) return;
  const perm = notifyPermission();
  const body = 'This is a test reminder from Ritual. Your reminders will look like this.';
  const shown = sendAppNotification('Ritual reminder', body);
  toast(shown ? 'Test sent as a browser alert and inside the app.' : (perm === 'default' ? 'Test shown inside the app. Press "Allow browser alerts" for desktop alerts.' : 'Test shown inside the app.'), 'bell');
}

/* ---------- Init ---------- */
function initAuto() {
  if (autoBound) return;
  autoBound = true;

  document.addEventListener('submit', (event) => {
    if (event.target && event.target.id === 'autoForm') {
      event.preventDefault();
      addAutoRule();
    } else if (event.target && event.target.id === 'alarmForm') {
      event.preventDefault();
      addAlarm();
    }
  });

  document.addEventListener('click', (event) => {
    const alarmEl = event.target.closest('[data-alarm-act]');
    if (alarmEl && account) {
      if (alarmEl.matches('input[type="checkbox"]')) return;
      const act = alarmEl.dataset.alarmAct;
      const id = alarmEl.dataset.id;
      if (act === 'delete') { deleteAlarm(id); return; }
      if (act === 'snooze') { snoozeAlarm(id); return; }
      if (act === 'stop') {
        if (alarmRingingId) closeAlarmRing(true);
        toast('Alarm stopped.', 'check');
        renderAlarmCard();
        return;
      }
      return;
    }
    const el = event.target.closest('[data-auto-act]');
    if (!el || !account) return;
    if (el.matches('input[type="checkbox"]')) return;
    const act = el.dataset.autoAct;
    const id = el.dataset.id;
    if (act === 'permit') setAutoRule(id, { permitted: true });
    else if (act === 'unpermit') setAutoRule(id, { permitted: false });
    else if (act === 'delete') deleteAutoRule(id);
  });

  document.addEventListener('change', (event) => {
    const alarmToggle = event.target.closest('input[data-alarm-act="toggle"]');
    if (alarmToggle && account) {
      const alarm = alarmById(alarmToggle.dataset.id);
      if (alarm) setAlarm(alarm.id, { enabled: alarmToggle.checked });
      return;
    }
    const el = event.target.closest('input[data-auto-act="toggle"]');
    if (!el || !account) return;
    setAutoRule(el.dataset.id, { enabled: el.checked });
  });

  const testBtn = $('notifyTestBtn');
  if (testBtn) testBtn.addEventListener('click', testNotification);
  const permBtn = $('notifyPermBtn');
  if (permBtn) permBtn.addEventListener('click', () => requestNotifyPermission(true));

  if (autoTimer) clearInterval(autoTimer);
  autoTimer = setInterval(() => {
    if (!account) return;
    runAutomations();
    runReminderCheck();
    runAlarms();
  }, AUTO_CHECK_MS);
  if (alarmTickTimer) clearInterval(alarmTickTimer);
  alarmTickTimer = setInterval(() => {
    if (!account) return;
    runAlarms();
    updateAlarmNext();
  }, 5000);
}
