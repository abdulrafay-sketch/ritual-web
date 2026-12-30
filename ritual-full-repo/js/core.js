/* Ritual — core: constants, helpers, storage, dates, model, backups */

const ACCOUNTS_KEY = 'ritual.accounts.v1';
const SESSION_KEY = 'ritual.session.v1';
const BRAND_KEY = 'ritual.brand.v1';
const DEMO_USERNAME = 'demo';
const APP_ID = 'ritual-habit-tracker';

const EMOJIS = ['💧', '📖', '🏃', '🧘', '🌙', '🥗', '✍️', '🚶', '🎸', '🧹', '💊', '☀️', '🚲', '🎨', '🧠', '🪴'];
const HABIT_COLORS = ['#3b9ab8', '#d68a2e', '#e8663d', '#7657d6', '#3b8f6b', '#c9527c', '#4f7fd6', '#8a6a4f'];
const ACCENTS = [
  { name: 'Habitify Blue', value: '#164af2' },
  { name: 'Indigo', value: '#5b5bd6' },
  { name: 'Teal', value: '#12a594' },
  { name: 'Green', value: '#2f8f6b' },
  { name: 'Amber', value: '#f0a020' },
  { name: 'Rose', value: '#e5484d' },
  { name: 'Blossom', value: '#c9527c' }
];
const DEFAULT_SETTINGS = {
  appName: 'Ritual',
  displayName: '',
  avatar: '',
  theme: 'light',
  accent: '#164af2',
  radius: 16,
  font: 'retro',
  compact: false,
  defaultPeriod: 'week',
  defaultChart: 'bar',
  weekStart: 1,
  autoDownload: true,
  align: 'center',
  startPage: 'today',
  motion: 'full',
  showcase: true,
  sound: true,
  voice: true,
  gender: 'auto',
  weatherLook: true,
  notify: false,
  notifyTime: '09:00'
};
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------- Tiny helpers ---------- */
const $ = (id) => document.getElementById(id);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
}
function plural(n, word) {
  return `${n} ${word}${Number(n) === 1 ? '' : 's'}`;
}
function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 22, g: 74, b: 242 };
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
function rgba(hex, alpha) {
  const c = hexToRgb(hex);
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}
function initialOf(text) {
  const chars = Array.from(String(text || '').trim());
  return chars.length ? chars[0].toUpperCase() : 'M';
}
function slugify(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'backup';
}
function newId(prefix = 'h') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
function randomHex(bytes) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}
async function hashPassword(password, salt) {
  if (!(window.crypto && crypto.subtle && crypto.subtle.digest)) throw new Error('NO_CRYPTO');
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- Session state ---------- */
let accounts = {};
let account = null;
let view = { period: 'week', chartType: 'bar', offset: 0 };
let chartMeta = null;
let lastChartWidth = 0;
let resizeTimer = null;
let downloadTimer = null;
let pendingDownloadReason = null;
let lastBackupAt = null;
let backupCount = 0;
let justChecking = null;
let habitModalState = { id: null, emoji: EMOJIS[0], color: HABIT_COLORS[0], custom: false };
let lastFocusedBeforeModal = null;
let drawerCloseTimer = null;
let authBusy = false;

/* ---------- Dates ---------- */
function pad2(n) { return String(n).padStart(2, '0'); }
function dateKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function todayDate() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate(), 12);
}
function todayKey() { return dateKey(todayDate()); }
function dateFromKey(key) {
  const parts = String(key || '').split('-').map(Number);
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12);
}
function isValidDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ''))) return false;
  const d = dateFromKey(key);
  return !Number.isNaN(d.getTime()) && dateKey(d) === key;
}
function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
}
function startOfWeek(d, weekStart) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  const diff = (x.getDay() - weekStart + 7) % 7;
  return addDays(x, -diff);
}
function daysBetween(a, b) {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}
function longDate(d) { return `${DOW_LONG[d.getDay()]}, ${MONTHS_LONG[d.getMonth()]} ${d.getDate()}`; }
function monthYear(d) { return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; }
function shortDate(d) { return `${DOW_SHORT[d.getDay()]}, ${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`; }
function weekRangeLabel(start, end) {
  const sM = MONTHS_SHORT[start.getMonth()];
  const eM = MONTHS_SHORT[end.getMonth()];
  if (start.getFullYear() !== end.getFullYear()) {
    return `${sM} ${start.getDate()}, ${start.getFullYear()} – ${eM} ${end.getDate()}, ${end.getFullYear()}`;
  }
  if (start.getMonth() === end.getMonth()) {
    return `${sM} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`;
  }
  return `${sM} ${start.getDate()} – ${eM} ${end.getDate()}, ${end.getFullYear()}`;
}
function formatTime(d) {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/* ---------- Storage ---------- */
function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const valid = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    const lightDefault = localStorage.getItem('ritual.themeLightDefault') === '2';
    if (!lightDefault) {
      let changed = false;
      Object.keys(valid).forEach((key) => {
        const acc = valid[key];
        if (acc && acc.settings && (acc.settings.theme === 'dark' || acc.settings.theme === 'system')) {
          acc.settings.theme = 'light';
          changed = true;
        }
      });
      if (changed) localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(valid));
      localStorage.setItem('ritual.themeLightDefault', '2');
    }
    const retro = localStorage.getItem('ritual.retroFontDefault') === '1';
    if (!retro) {
      let changed = false;
      Object.keys(valid).forEach((key) => {
        const acc = valid[key];
        if (acc && acc.settings && acc.settings.font !== 'retro') {
          acc.settings.font = 'retro';
          changed = true;
        }
      });
      if (changed) localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(valid));
      localStorage.setItem('ritual.retroFontDefault', '1');
    }
    return valid;
  } catch (err) {
    console.warn('Could not read saved accounts.', err);
    return {};
  }
}
function saveAccounts(skipCloud = false) {
  let ok = false;
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    ok = true;
  } catch (err) {
    console.warn('Could not save accounts.', err);
    toast('This browser could not save your data. Download a backup now.', 'x');
  }
  if (ok && !skipCloud && typeof cloudOnLocalSave === 'function') {
    try { cloudOnLocalSave(); } catch (err) { console.warn('Cloud queue skipped.', err); }
  }
  return ok;
}

/* ---------- Settings ---------- */
function normalizeSettings(raw, fallbackName = '') {
  const input = raw && typeof raw === 'object' ? raw : {};
  const s = { ...DEFAULT_SETTINGS, ...input };
  s.appName = String(s.appName || '').trim().slice(0, 18) || DEFAULT_SETTINGS.appName;
  s.displayName = String(s.displayName || '').trim().slice(0, 30) || String(fallbackName || '').trim().slice(0, 30) || 'Friend';
  s.avatar = String(s.avatar || '').trim().slice(0, 6);
  s.theme = ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'light';
  s.accent = ACCENTS.some((a) => a.value === s.accent) ? s.accent : DEFAULT_SETTINGS.accent;
  s.radius = clamp(Math.round(Number(s.radius) || 20), 8, 28);
  s.font = s.font === 'modern' ? 'retro' : (['retro', 'editorial', 'friendly'].includes(s.font) ? s.font : 'retro');
  s.compact = Boolean(s.compact);
  s.defaultPeriod = ['week', 'month'].includes(s.defaultPeriod) ? s.defaultPeriod : 'week';
  s.defaultChart = ['bar', 'line', 'heatmap'].includes(s.defaultChart) ? s.defaultChart : 'bar';
  s.weekStart = Number(s.weekStart) === 0 ? 0 : 1;
  s.autoDownload = s.autoDownload !== false;
  s.align = ['left', 'center'].includes(s.align) ? s.align : 'center';
  s.startPage = ['today', 'analytics', 'games', 'coach', 'habitsSection'].includes(s.startPage) ? s.startPage : 'today';
  s.motion = s.motion === 'reduced' ? 'reduced' : 'full';
  s.showcase = s.showcase !== false;
  s.sound = s.sound !== false;
  s.voice = s.voice !== false;
  s.gender = ['auto', 'male', 'female', 'neutral'].includes(s.gender) ? s.gender : 'auto';
  s.weatherLook = s.weatherLook !== false;
  delete s.gyroSense;
  s.notify = s.notify === true;
  s.notifyTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s.notifyTime || '')) ? String(s.notifyTime) : '09:00';
  return s;
}
function resolveGender(s) {
  const pref = s && s.gender ? s.gender : 'auto';
  if (pref === 'male' || pref === 'female' || pref === 'neutral') return pref;
  const sex = account && account.profile ? account.profile.sex : 'other';
  return sex === 'male' || sex === 'female' ? sex : 'neutral';
}
function resolveTheme(pref) {
  if (pref === 'system') {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return pref === 'dark' ? 'dark' : 'light';
}
function setAccentVars(hex) {
  const c = hexToRgb(hex);
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--accent-rgb', `${c.r}, ${c.g}, ${c.b}`);
}
function updateBrandElements(name) {
  $$('[data-brand]').forEach((el) => { el.textContent = name; });
}
function applySettingsLook() {
  if (!account) return;
  const s = account.settings;
  const root = document.documentElement;
  const resolved = resolveTheme(s.theme);
  root.dataset.theme = resolved;
  root.dataset.font = s.font;
  root.dataset.density = s.compact ? 'compact' : 'comfortable';
  root.dataset.align = s.align;
  root.dataset.motion = s.motion;
  root.dataset.gender = resolveGender(s);
  root.style.setProperty('--radius', `${s.radius}px`);
  setAccentVars(s.accent);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0c111c' : '#f5f6f8');
  updateBrandElements(s.appName);
  document.title = `${s.appName} · Habit tracker`;
  try { localStorage.setItem(BRAND_KEY, s.appName); } catch (err) { /* ignore */ }
  if (typeof applyWeatherLook === 'function') applyWeatherLook();
}
function resetAuthLook() {
  const root = document.documentElement;
  root.dataset.theme = 'light';
  root.dataset.font = 'retro';
  root.dataset.density = 'comfortable';
  root.dataset.align = 'center';
  root.dataset.motion = 'full';
  root.dataset.gender = 'neutral';
  root.style.setProperty('--radius', '16px');
  setAccentVars(DEFAULT_SETTINGS.accent);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#f5f6f8');
  let brand = DEFAULT_SETTINGS.appName;
  try { brand = localStorage.getItem(BRAND_KEY) || DEFAULT_SETTINGS.appName; } catch (err) { /* ignore */ }
  updateBrandElements(brand);
  document.title = `${brand} · Habit tracker`;
  if (typeof applyWeatherLook === 'function') applyWeatherLook();
}
function avatarLabel(settings, name) {
  return (settings.avatar || '').trim() || initialOf(settings.displayName || name || '');
}

/* ---------- Extra account data: security, mood, freezes, notes, habit tiers ---------- */
const MOOD_INFO = {
  high: { key: 'high', label: 'High energy', short: 'High', emoji: '⚡', text: 'Bonus version of each habit.' },
  normal: { key: 'normal', label: 'Normal day', short: 'Normal', emoji: '🙂', text: 'Your standard habits.' },
  low: { key: 'low', label: 'Low energy', short: 'Low', emoji: '🌙', text: 'Realistic minimum version of each habit.' }
};
const SECURITY_INFO = {
  low: { label: 'Low', desc: 'Every opening goes straight to your main page.' },
  medium: { label: 'Medium', desc: 'Your PIN is needed at every opening. Sign-in details are not needed.' },
  high: { label: 'High', desc: 'Your sign-in details and your PIN are needed at every opening.' }
};
const FREEZE_LIMIT_PER_MONTH = 2;

function defaultSecurity() {
  return { level: 'low', pinSalt: '', pinHash: '', setupDone: false };
}
function sanitizeSecurity(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const level = ['low', 'medium', 'high'].includes(s.level) ? s.level : 'low';
  const pinHash = /^[0-9a-f]{64}$/.test(String(s.pinHash || '')) ? String(s.pinHash) : '';
  const pinSalt = /^[0-9a-f]{16,64}$/.test(String(s.pinSalt || '')) ? String(s.pinSalt) : '';
  const hasPin = Boolean(pinHash && pinSalt);
  return {
    level: level !== 'low' && !hasPin ? 'low' : level,
    pinSalt: hasPin ? pinSalt : '',
    pinHash: hasPin ? pinHash : '',
    setupDone: s.setupDone === true
  };
}
function sanitizeExtra(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const moods = {};
  if (src.moods && typeof src.moods === 'object') {
    Object.keys(src.moods).forEach((key) => {
      if (isValidDateKey(key) && Object.prototype.hasOwnProperty.call(MOOD_INFO, src.moods[key])) moods[key] = src.moods[key];
    });
  }
  const freezes = {};
  if (src.freezes && typeof src.freezes === 'object') {
    Object.keys(src.freezes).forEach((key) => {
      if (isValidDateKey(key) && (src.freezes[key] === 'freeze' || src.freezes[key] === 'skip')) freezes[key] = src.freezes[key];
    });
  }
  const notes = {};
  if (src.notes && typeof src.notes === 'object') {
    Object.keys(src.notes).forEach((key) => {
      if (!isValidDateKey(key)) return;
      const text = String(src.notes[key] == null ? '' : src.notes[key]).trim().slice(0, 1000);
      if (text) notes[key] = text;
    });
  }
  const tiers = {};
  if (src.tiers && typeof src.tiers === 'object') {
    Object.keys(src.tiers).forEach((id) => {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
      const t = src.tiers[id];
      if (!t || typeof t !== 'object') return;
      const low = String(t.low == null ? '' : t.low).trim().slice(0, 60);
      const high = String(t.high == null ? '' : t.high).trim().slice(0, 60);
      if (low || high) tiers[id] = { low, high };
    });
  }
  return { security: sanitizeSecurity(src.security), moods, freezes, notes, tiers };
}
function accountExtraPayload(record) {
  const src = record && typeof record === 'object' ? record : {};
  return sanitizeExtra({ security: src.security, moods: src.moods, freezes: src.freezes, notes: src.notes, tiers: src.tiers });
}
function applyAccountExtra(record, raw) {
  if (!record || typeof record !== 'object') return;
  const extra = sanitizeExtra(raw);
  record.security = extra.security;
  record.moods = extra.moods;
  record.freezes = extra.freezes;
  record.notes = extra.notes;
  record.tiers = extra.tiers;
}
function moodForDay(key) {
  const value = account && account.moods ? account.moods[key] : '';
  return Object.prototype.hasOwnProperty.call(MOOD_INFO, value) ? value : 'normal';
}
function tierLabelFor(habit, tier) {
  if (!habit) return '';
  const custom = account && account.tiers ? account.tiers[habit.id] : null;
  if (tier === 'low') return (custom && custom.low) || `Tiny step: ${habit.name}`;
  if (tier === 'high') return (custom && custom.high) || `Bonus round: ${habit.name}`;
  return habit.name;
}
function dayProtected(key) {
  const value = account && account.freezes ? account.freezes[key] : '';
  return value === 'freeze' || value === 'skip' ? value : '';
}
function freezeLeftForMonth(month) {
  const used = Object.keys((account && account.freezes) || {}).filter((key) => key.slice(0, 7) === month && account.freezes[key] === 'freeze').length;
  return Math.max(0, FREEZE_LIMIT_PER_MONTH - used);
}
function freezeLeftThisMonth() {
  return freezeLeftForMonth(todayKey().slice(0, 7));
}
function earnedBadges() {
  if (!account) return [];
  const total = totalCheckins();
  const ps = perfectStreak();
  const points = account.game ? Number(account.game.points) || 0 : 0;
  const moodsUsed = new Set(Object.values(account.moods || {}));
  const noteCount = Object.keys(account.notes || {}).filter((key) => String(account.notes[key] || '').trim()).length;
  return [
    { id: 'first', icon: '🌱', name: 'First step', desc: 'Check off your first habit', earned: total >= 1 },
    { id: 'streak3', icon: '🔥', name: 'On a roll', desc: '3-day perfect streak', earned: ps.best >= 3 },
    { id: 'streak7', icon: '⚡', name: 'Week warrior', desc: '7-day perfect streak', earned: ps.best >= 7 },
    { id: 'checks25', icon: '✅', name: '25 check-ins', desc: '25 total check-ins', earned: total >= 25 },
    { id: 'points100', icon: '🏆', name: '100 points', desc: 'Earn 100 points', earned: points >= 100 },
    { id: 'moods', icon: '🎭', name: 'Mood aware', desc: 'Use all three moods', earned: moodsUsed.has('high') && moodsUsed.has('normal') && moodsUsed.has('low') },
    { id: 'notes5', icon: '📝', name: 'Note keeper', desc: 'Write notes on 5 days', earned: noteCount >= 5 }
  ];
}

/* ---------- Habit + check-in model ---------- */
function sanitizeHabits(rawHabits) {
  const out = [];
  const seen = new Set();
  (Array.isArray(rawHabits) ? rawHabits : []).forEach((h, index) => {
    if (!h || typeof h !== 'object') return;
    let id = String(h.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!id || seen.has(id)) {
      do { id = newId('h'); } while (seen.has(id));
    }
    seen.add(id);
    const name = String(h.name || '').trim().slice(0, 40) || 'Untitled habit';
    const emoji = String(h.emoji || '✨').trim().slice(0, 8) || '✨';
    const color = /^#[0-9a-fA-F]{6}$/.test(String(h.color || '')) ? h.color : HABIT_COLORS[0];
    const target = clamp(Math.round(Number(h.target) || 7), 1, 7);
    const createdAt = isValidDateKey(h.createdAt) ? h.createdAt : todayKey();
    const order = Number.isFinite(Number(h.order)) ? Number(h.order) : index;
    out.push({ id, name, emoji, color, target, createdAt, order });
  });
  out.sort((a, b) => a.order - b.order);
  return out.map((h, i) => ({ ...h, order: i }));
}
function sanitizeCheckins(raw, habits) {
  const out = {};
  const source = raw && typeof raw === 'object' ? raw : {};
  habits.forEach((h) => {
    const map = source[h.id];
    const clean = {};
    if (map && typeof map === 'object') {
      Object.keys(map).forEach((key) => {
        if (map[key] && isValidDateKey(key)) clean[key] = true;
      });
    }
    out[h.id] = clean;
  });
  return out;
}
function activeHabitsOn(key) {
  return account.habits.filter((h) => h.createdAt <= key);
}
function isDone(habitId, key) {
  return Boolean(account.checkins[habitId] && account.checkins[habitId][key]);
}
function dayStats(key) {
  const active = activeHabitsOn(key);
  let done = 0;
  active.forEach((h) => { if (isDone(h.id, key)) done += 1; });
  const total = active.length;
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}
function habitDoneCountBetween(habitId, startKey, endKey) {
  const map = account.checkins[habitId] || {};
  let count = 0;
  Object.keys(map).forEach((key) => {
    if (map[key] && key >= startKey && key <= endKey) count += 1;
  });
  return count;
}
function totalCheckins() {
  let total = 0;
  Object.values(account.checkins || {}).forEach((map) => {
    Object.values(map || {}).forEach((v) => { if (v) total += 1; });
  });
  return total;
}

/* ---------- Game progress: points, levels, task rewards ---------- */
const LEVEL_SIZE = 100;
const TASK_BASE_POINTS = 10;
const TASK_STREAK_STEP = 5;
const TASK_STREAK_CAP = 10;
const PERFECT_DAY_BONUS = 25;

function sanitizeGame(raw) {
  const g = raw && typeof raw === 'object' ? raw : {};
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  const awards = {};
  if (g.awards && typeof g.awards === 'object') {
    Object.keys(g.awards).forEach((hid) => {
      const map = g.awards[hid];
      if (!map || typeof map !== 'object') return;
      const clean = {};
      Object.keys(map).forEach((key) => { if (isValidDateKey(key)) clean[key] = num(map[key]); });
      if (Object.keys(clean).length) awards[hid] = clean;
    });
  }
  const bonus = {};
  if (g.bonus && typeof g.bonus === 'object') {
    Object.keys(g.bonus).forEach((key) => { if (isValidDateKey(key)) bonus[key] = num(g.bonus[key]); });
  }
  return {
    points: num(g.points),
    totalEarned: num(g.totalEarned),
    gamesPlayed: num(g.gamesPlayed),
    bestGame: num(g.bestGame),
    awards,
    bonus
  };
}
/* ---------- Personal profile for the coach page ---------- */
function sanitizeProfile(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const whole = (v, min, max) => {
    const n = Math.round(Number(v) || 0);
    return n >= min && n <= max ? n : 0;
  };
  const w = Math.round((Number(p.weight) || 0) * 10) / 10;
  const sexes = ['female', 'male', 'other'];
  const levels = ['sedentary', 'light', 'moderate', 'high'];
  const goals = ['lose', 'maintain', 'gain', 'habits'];
  return {
    height: whole(p.height, 100, 250),
    weight: w >= 30 && w <= 350 ? w : 0,
    age: whole(p.age, 10, 110),
    sex: sexes.includes(p.sex) ? p.sex : 'other',
    activity: levels.includes(p.activity) ? p.activity : 'light',
    goal: goals.includes(p.goal) ? p.goal : 'maintain'
  };
}
/* ---------- Automation rules (auto check-in with permission) ---------- */
function sanitizeAutomations(raw, habits) {
  const list = Array.isArray(raw) ? raw : [];
  const ids = new Set((habits || []).map((h) => h.id));
  const seen = new Set();
  const out = [];
  list.forEach((r) => {
    if (!r || typeof r !== 'object') return;
    const habitId = String(r.habitId || '');
    if (!ids.has(habitId)) return;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(r.time || '')) ? String(r.time) : '20:00';
    let id = String(r.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!id || seen.has(id)) id = newId('a');
    seen.add(id);
    out.push({
      id,
      habitId,
      time,
      enabled: r.enabled !== false,
      permitted: r.permitted === true,
      lastRun: isValidDateKey(r.lastRun) ? r.lastRun : ''
    });
  });
  return out.slice(0, 12);
}

/* ---------- Alarms ---------- */
function sanitizeAlarms(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  list.forEach((a) => {
    if (!a || typeof a !== 'object') return;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(a.time || '')) ? String(a.time) : '';
    if (!time) return;
    let id = String(a.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!id || seen.has(id)) id = newId('al');
    seen.add(id);
    const label = String(a.label || '').trim().slice(0, 40) || 'Alarm';
    const snooze = Number(a.snoozeUntil);
    out.push({
      id, time, label,
      enabled: a.enabled !== false,
      lastRing: isValidDateKey(a.lastRing) ? a.lastRing : '',
      snoozeUntil: Number.isFinite(snooze) && snooze > 0 ? Math.round(snooze) : 0
    });
  });
  out.sort((x, y) => x.time.localeCompare(y.time));
  return out.slice(0, 12);
}

function gameLevel() {
  const g = account && account.game ? account.game : { points: 0 };
  const level = Math.floor(g.points / LEVEL_SIZE) + 1;
  const into = g.points % LEVEL_SIZE;
  return { level, into, need: LEVEL_SIZE, pct: Math.round((into / LEVEL_SIZE) * 100), toNext: LEVEL_SIZE - into };
}
function addGamePoints(amount) {
  if (!account) return 0;
  if (!account.game) account.game = sanitizeGame(null);
  const n = Math.max(0, Math.round(Number(amount) || 0));
  if (!n) return 0;
  account.game.points += n;
  account.game.totalEarned = (account.game.totalEarned || 0) + n;
  return n;
}
function taskPointsForStreak(streak) {
  const s = Math.max(1, Math.round(Number(streak) || 1));
  return TASK_BASE_POINTS + Math.min(s, TASK_STREAK_CAP) * TASK_STREAK_STEP;
}
function habitStreak(habitId) {
  const todayK = todayKey();
  let cursor = todayDate();
  let streak = 0;
  let guard = 0;
  while (guard < 3700) {
    const key = dateKey(cursor);
    if (isDone(habitId, key)) {
      streak += 1;
    } else if (dayProtected(key)) {
      // A rest day or a streak freeze keeps the streak safe without adding a day.
    } else if (key !== todayK) {
      break;
    }
    cursor = addDays(cursor, -1);
    guard += 1;
  }
  return streak;
}
function perfectStreak() {
  if (!account.habits.length) return { current: 0, best: 0, todayPerfect: false };
  const today = todayDate();
  const todayK = dateKey(today);
  const startKey = account.habits.reduce((min, h) => (h.createdAt < min ? h.createdAt : min), todayK);
  let cursor = dateFromKey(startKey);
  let run = 0, best = 0, todayRun = 0, todayDone = false;
  let guard = 0;
  while (dateKey(cursor) <= todayK && guard < 6000) {
    const key = dateKey(cursor);
    const st = dayStats(key);
    const perfect = st.total > 0 && st.done === st.total;
    if (perfect) {
      run += 1;
    } else if (dayProtected(key)) {
      // Protected days hold the streak in place. They do not add a day.
    } else if (st.total > 0 && key !== todayK) {
      run = 0;
    }
    if (run > best) best = run;
    if (key === todayK) { todayRun = run; todayDone = perfect; }
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return { current: todayRun, best, todayPerfect: todayDone };
}
function goalLabel(target) {
  const n = Number(target);
  if (n >= 7) return 'Every day';
  if (n <= 1) return 'Once a week';
  return `${n} days a week`;
}
function starterHabits(createdAt) {
  return [
    { id: newId('h'), name: 'Drink more water', emoji: '💧', color: '#3b9ab8', target: 7, createdAt, order: 0 },
    { id: newId('h'), name: 'Read 10 pages', emoji: '📖', color: '#d68a2e', target: 5, createdAt, order: 1 },
    { id: newId('h'), name: 'Evening stretch', emoji: '🧘', color: '#3b8f6b', target: 3, createdAt, order: 2 }
  ];
}
function seededRandom(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
  return ((h >>> 0) % 10000) / 10000;
}
function buildDemoAccount() {
  const today = todayDate();
  const start = addDays(today, -74);
  const startKey = dateKey(start);
  const defs = [
    { id: 'demo-water', name: 'Drink 8 glasses of water', emoji: '💧', color: '#3b9ab8', target: 7, p: 0.86 },
    { id: 'demo-read', name: 'Read 20 minutes', emoji: '📖', color: '#d68a2e', target: 5, p: 0.72 },
    { id: 'demo-move', name: 'Move your body', emoji: '🏃', color: '#e8663d', target: 4, p: 0.58 },
    { id: 'demo-screens', name: 'No screens after 10 pm', emoji: '🌙', color: '#7657d6', target: 5, p: 0.63 },
    { id: 'demo-write', name: 'Write one line', emoji: '✍️', color: '#3b8f6b', target: 3, p: 0.72 }
  ];
  const habits = [];
  const checkins = {};
  defs.forEach((def, index) => {
    habits.push({ id: def.id, name: def.name, emoji: def.emoji, color: def.color, target: def.target, createdAt: startKey, order: index });
    const map = {};
    for (let offset = 0; offset <= 74; offset += 1) {
      const key = dateKey(addDays(today, -offset));
      let done;
      if (offset === 0) done = index < 3;            // today: 3 of 5 done
      else if (offset === 1 || offset === 2) done = true; // a 2-day perfect streak
      else done = seededRandom(`${def.id}|${key}`) < def.p;
      if (done) map[key] = true;
    }
    checkins[def.id] = map;
  });
  return {
    username: DEMO_USERNAME,
    name: 'Maya',
    salt: '',
    passwordHash: '',
    createdAt: new Date().toISOString(),
    isDemo: true,
    habits,
    checkins,
    profile: sanitizeProfile({ height: 168, weight: 65, age: 29, sex: 'female', activity: 'light', goal: 'maintain' }),
    automations: [],
    alarms: [],
    settings: normalizeSettings({ displayName: 'Maya' }, 'Maya')
  };
}

/* ---------- Export + downloads ---------- */
function buildExport(reason) {
  const s = account.settings;
  const keys = [];
  account.habits.forEach((h) => {
    const map = account.checkins[h.id] || {};
    Object.keys(map).forEach((key) => { if (map[key]) keys.push(key); });
  });
  keys.sort();
  const ps = perfectStreak();
  return {
    appId: APP_ID,
    schemaVersion: 1,
    exportType: 'full-account-backup',
    reason,
    exportedAt: new Date().toISOString(),
    meta: {
      appName: s.appName,
      timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown'),
      locale: navigator.language || 'en',
      storage: 'browser localStorage',
      generator: 'Ritual Habit Tracker 1.0'
    },
    account: {
      username: account.username,
      name: account.name,
      displayName: s.displayName,
      joinedAt: account.createdAt,
      isDemo: Boolean(account.isDemo)
    },
    integrations: {
      googleDrive: (typeof googleIsConnected === 'function' && googleIsConnected())
        ? {
            connected: true,
            email: account.google.email || '',
            folderName: 'Ritual Backups',
            lastBackupAt: account.google.lastBackupAt || null
          }
        : null
    },
    settings: { ...s },
    extra: accountExtraPayload(account),
    habits: account.habits.map((h) => ({ ...h })),
    checkins: JSON.parse(JSON.stringify(account.checkins || {})),
    game: JSON.parse(JSON.stringify(account.game || sanitizeGame(null))),
    profile: sanitizeProfile(account.profile),
    automations: sanitizeAutomations(account.automations, account.habits),
    alarms: sanitizeAlarms(account.alarms),
    summary: {
      habitCount: account.habits.length,
      totalCheckins: keys.length,
      daysWithCheckins: new Set(keys).size,
      firstCheckin: keys[0] || null,
      lastCheckin: keys[keys.length - 1] || null,
      currentPerfectStreak: ps.current,
      bestPerfectStreak: ps.best
    }
  };
}
function backupFileName(reason) {
  const now = new Date();
  const stamp = `${dateKey(now)}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  return `${slugify(account.settings.appName)}-${slugify(account.username)}-${stamp}.json`;
}
function performDownload(reason) {
  if (!account) return;
  try {
    const payload = buildExport(reason);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = backupFileName(reason);
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    noteBackupSaved();
  } catch (err) {
    console.warn('Backup download failed.', err);
    toast('The backup download could not start. Try the Download my data button.', 'x');
  }
}
function noteBackupSaved() {
  lastBackupAt = new Date();
  backupCount += 1;
  updateBackupStatus(true);
}

/* ---------- Backup folder (File System Access API: Chrome + Edge) ---------- */
const FOLDER_DB = 'ritual-folder-db';
const FOLDER_STORE = 'handles';
const FOLDER_KEY = 'backupFolder';
const FOLDER_SUBNAME = 'Ritual Backups';
const FOLDER_SUPPORTED = typeof window.showDirectoryPicker === 'function';
let backupFolderRoot = null;
let backupFolderDir = null;
let backupFolderState = FOLDER_SUPPORTED ? 'none' : 'unsupported';

function folderDbOpen() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('NO_IDB')); return; }
    const req = indexedDB.open(FOLDER_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(FOLDER_STORE)) req.result.createObjectStore(FOLDER_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function folderStore(mode, action) {
  return folderDbOpen()
    .then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(FOLDER_STORE, mode);
      const req = action(tx.objectStore(FOLDER_STORE));
      tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    }))
    .catch((err) => { console.warn('Backup folder storage problem.', err); return undefined; });
}
function folderRootName() {
  return backupFolderRoot ? `${backupFolderRoot.name}/${FOLDER_SUBNAME}` : FOLDER_SUBNAME;
}
function folderBackupFileName() {
  return `ritual-${slugify(account.username)}-backup.json`;
}
async function loadBackupFolder() {
  if (!FOLDER_SUPPORTED) { backupFolderState = 'unsupported'; renderFolderCard(); return; }
  const root = await folderStore('readonly', (s) => s.get(FOLDER_KEY));
  if (!root) { renderFolderCard(); return; }
  try {
    backupFolderRoot = root;
    const st = typeof root.queryPermission === 'function' ? await root.queryPermission({ mode: 'readwrite' }) : 'granted';
    if (st === 'granted') {
      backupFolderDir = await root.getDirectoryHandle(FOLDER_SUBNAME, { create: true });
      backupFolderState = 'granted';
    } else {
      backupFolderState = 'prompt';
    }
  } catch (err) {
    console.warn('Backup folder is not available.', err);
    backupFolderRoot = null;
    backupFolderDir = null;
    backupFolderState = 'none';
  }
  renderFolderCard();
  if (account) updateBackupStatus(false);
}
async function chooseBackupFolder() {
  if (!account) return;
  if (!FOLDER_SUPPORTED) {
    toast('This browser cannot save to a folder. Backups go to your Downloads folder.', 'x');
    return;
  }
  try {
    const root = await window.showDirectoryPicker({ id: 'ritual-backups', mode: 'readwrite', startIn: 'documents' });
    const dir = await root.getDirectoryHandle(FOLDER_SUBNAME, { create: true });
    backupFolderRoot = root;
    backupFolderDir = dir;
    backupFolderState = 'granted';
    await folderStore('readwrite', (s) => s.put(root, FOLDER_KEY));
    renderFolderCard();
    updateBackupStatus(false);
    toast(`Backups now save in "${folderRootName()}".`, 'check');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    console.warn('Could not link a backup folder.', err);
    toast('Could not open that folder. Backups still download to your Downloads folder.', 'x');
  }
}
async function allowBackupFolder() {
  if (!backupFolderRoot) { chooseBackupFolder(); return; }
  try {
    const st = typeof backupFolderRoot.requestPermission === 'function'
      ? await backupFolderRoot.requestPermission({ mode: 'readwrite' })
      : 'granted';
    if (st !== 'granted') { toast('Permission was not given. Backups still download.', 'x'); return; }
    backupFolderDir = await backupFolderRoot.getDirectoryHandle(FOLDER_SUBNAME, { create: true });
    backupFolderState = 'granted';
    renderFolderCard();
    updateBackupStatus(false);
    toast('Backup folder is ready again.', 'check');
  } catch (err) {
    console.warn('Could not get folder permission.', err);
    toast('Could not open the folder. Choose it again.', 'x');
  }
}
async function unlinkBackupFolder() {
  if (!backupFolderRoot) return;
  const ok = window.confirm('Stop saving backups in this folder? Backups will download to your Downloads folder again.');
  if (!ok) return;
  backupFolderRoot = null;
  backupFolderDir = null;
  backupFolderState = 'none';
  await folderStore('readwrite', (s) => s.delete(FOLDER_KEY));
  renderFolderCard();
  updateBackupStatus(false);
  toast('Backup folder removed. Backups download again.', 'trash');
}
async function saveToBackupFolder(reason) {
  if (!account || backupFolderState !== 'granted' || !backupFolderDir || !backupFolderRoot) return false;
  try {
    if (typeof backupFolderRoot.queryPermission === 'function') {
      const st = await backupFolderRoot.queryPermission({ mode: 'readwrite' });
      if (st !== 'granted') {
        backupFolderDir = null;
        backupFolderState = st === 'prompt' ? 'prompt' : 'none';
        renderFolderCard();
        return false;
      }
    }
    backupFolderDir = await backupFolderRoot.getDirectoryHandle(FOLDER_SUBNAME, { create: true });
    const payload = buildExport(reason);
    const handle = await backupFolderDir.getFileHandle(folderBackupFileName(), { create: true });
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();
    noteBackupSaved();
    return true;
  } catch (err) {
    console.warn('Folder backup failed.', err);
    if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
      backupFolderDir = null;
      backupFolderState = 'prompt';
      renderFolderCard();
    }
    return false;
  }
}
async function localBackup(reason) {
  if (await saveToBackupFolder(reason)) return true;
  performDownload(reason);
  return false;
}
function renderFolderCard() {
  const title = $('backupFolderTitle');
  const hint = $('backupFolderHint');
  const chooseBtn = $('chooseBackupFolderBtn');
  const chooseLabel = $('chooseBackupFolderLabel');
  const unlinkBtn = $('unlinkBackupFolderBtn');
  if (!title || !hint) return;
  if (backupFolderState === 'unsupported') {
    title.textContent = 'Backup folder on this computer';
    hint.textContent = 'This browser cannot save to a chosen folder. Backups go to your Downloads folder. Tip: in browser settings, turn on "Ask where to save each file" to pick a folder each time.';
    if (chooseBtn) chooseBtn.hidden = true;
    if (unlinkBtn) unlinkBtn.hidden = true;
    return;
  }
  if (backupFolderState === 'granted') {
    title.textContent = 'Saving backups in a folder';
    hint.textContent = `Every change updates the same file, ${account ? folderBackupFileName() : 'your backup file'}, in "${folderRootName()}" on this computer instead of your Downloads folder.`;
    if (chooseBtn) { chooseBtn.hidden = false; if (chooseLabel) chooseLabel.textContent = 'Change folder'; }
    if (unlinkBtn) unlinkBtn.hidden = false;
    return;
  }
  if (backupFolderState === 'prompt') {
    title.textContent = 'Backup folder needs your OK';
    hint.textContent = `Your browser needs your permission again to save in "${folderRootName()}". Press "Allow folder" to turn it back on. Until then, backups download to your Downloads folder.`;
    if (chooseBtn) { chooseBtn.hidden = false; if (chooseLabel) chooseLabel.textContent = 'Allow folder'; }
    if (unlinkBtn) unlinkBtn.hidden = false;
    return;
  }
  title.textContent = 'Backup folder on this computer';
  hint.textContent = 'No folder chosen yet. Backups go to your Downloads folder. Choose a folder once, and every backup will save inside a new "Ritual Backups" folder there.';
  if (chooseBtn) { chooseBtn.hidden = false; if (chooseLabel) chooseLabel.textContent = 'Choose folder'; }
  if (unlinkBtn) unlinkBtn.hidden = true;
}
function queueAutoDownload(reason) {
  if (!account || !account.settings.autoDownload) return;
  pendingDownloadReason = reason || 'auto-backup';
  clearTimeout(downloadTimer);
  downloadTimer = setTimeout(() => {
    downloadTimer = null;
    const why = pendingDownloadReason || 'auto-backup';
    pendingDownloadReason = null;
    if (account && account.settings.autoDownload) routeBackupNow(why);
  }, 420);
}
function commit(reason, options = {}) {
  if (!account) return;
  const download = options.download !== false;
  const delay = options.delay == null ? 420 : options.delay;
  saveAccounts();
  if (download && account.settings.autoDownload) {
    if (delay <= 0) {
      clearTimeout(downloadTimer);
      downloadTimer = null;
      pendingDownloadReason = null;
      routeBackupNow(reason);
    } else {
      queueAutoDownload(reason);
    }
  }
  updateBackupStatus(false);
}
function backupStatusLabel() {
  if (!lastBackupAt) return 'Auto-backup on';
  const diff = Date.now() - lastBackupAt.getTime();
  if (diff < 20000) return 'Backed up just now';
  if (diff < 3600000) return `Backed up ${Math.max(1, Math.floor(diff / 60000))}m ago`;
  return `Backed up at ${formatTime(lastBackupAt)}`;
}
function setSidebarBackupButton(mode) {
  const btn = $('sidebarBackupBtn');
  if (!btn) return;
  if (mode === 'drive') {
    btn.dataset.action = 'backup-to-drive';
    btn.innerHTML = '<svg class="icon"><use href="#i-cloud"></use></svg>Back up to Drive';
  } else {
    btn.dataset.action = 'download-data';
    btn.innerHTML = '<svg class="icon"><use href="#i-download"></use></svg>Download my data';
  }
}
function updateBackupStatus(pulse = false) {
  if (!account) return;
  const connected = googleIsConnected();
  const ready = driveReady();
  const auto = account.settings.autoDownload;
  const pill = $('backupStatus');
  const text = $('backupStatusText');
  const warn = auto && connected && !ready;
  if (pill) {
    pill.classList.toggle('is-off', !auto);
    pill.classList.toggle('is-warn', warn);
  }
  if (text) {
    let label;
    if (!auto) label = 'Auto-backup off';
    else if (connected && !ready) label = 'Drive: sign in again';
    else if (connected) label = driveStatusLabel();
    else label = backupStatusLabel();
    text.textContent = label;
  }
  if (pulse && pill) {
    pill.classList.remove('is-pulsing');
    void pill.offsetWidth;
    pill.classList.add('is-pulsing');
    setTimeout(() => pill.classList.remove('is-pulsing'), 700);
  }

  const autoTitle = $('autoBackupTitle');
  const autoHint = $('autoBackupHint');
  if (autoTitle && autoHint) {
    if (connected) {
      autoTitle.textContent = 'Auto-backup after every change';
      autoHint.textContent = ready
        ? 'Each check-in, habit edit, and setting change uploads one complete backup to your Google Drive.'
        : 'Google sign-in has expired. Changes download a local backup instead until you sign in again.';
    } else {
      autoTitle.textContent = 'Auto-download after every change';
      autoHint.textContent = backupFolderState === 'granted'
        ? 'Each check-in, habit edit, and setting change updates the same JSON backup file in your backup folder.'
        : 'Each check-in, habit edit, and setting change downloads one complete JSON backup of this account.';
    }
  }

  const sideTitle = $('sidebarBackupTitle');
  const sideText = $('sidebarBackupText');
  if (connected && ready) {
    setSidebarBackupButton('drive');
    if (sideTitle) sideTitle.textContent = auto ? (account.google.lastBackupAt ? 'Drive backup is up to date' : 'Google Drive backup is on') : 'Google Drive is connected';
    if (sideText) sideText.textContent = auto ? 'Every change uploads a full copy to your Drive.' : 'Auto-backup is off. Use the button to back up now.';
  } else if (connected) {
    setSidebarBackupButton('download');
    if (sideTitle) sideTitle.textContent = auto ? 'Google Drive needs sign-in' : 'Auto-backup is off';
    if (sideText) sideText.textContent = auto ? 'Sign in again in Customize. Local backups still work.' : 'Sign in again in Customize to use Drive again.';
  } else {
    setSidebarBackupButton('download');
    const inFolder = backupFolderState === 'granted';
    if (sideTitle) sideTitle.textContent = auto ? (lastBackupAt ? 'Backup is up to date' : 'Auto-backup is on') : 'Auto-backup is off';
    if (sideText) sideText.textContent = auto
      ? (inFolder ? 'Every change updates your backup file.' : 'Every change downloads a full copy.')
      : 'Use the button below to download your data.';
  }

  const lastLabel = $('lastBackupLabel');
  if (lastLabel) {
    const inFolder = !connected && backupFolderState === 'granted';
    lastLabel.textContent = lastBackupAt
      ? `${inFolder ? 'Last backup' : 'Last download'}: ${formatTime(lastBackupAt)}${inFolder ? '' : backupCount > 1 ? ` · ${backupCount} downloads this session` : ''}`
      : inFolder ? 'No backup saved in this session yet.' : 'No backup downloaded in this session yet.';
  }
  if (typeof renderFolderCard === 'function') renderFolderCard();
  if (typeof renderGoogleCard === 'function') renderGoogleCard();
  if (typeof renderCloudCard === 'function') renderCloudCard();
}
function withBackup(message) {
  if (!account || !account.settings.autoDownload) return `${message} Saved on this device.`;
  if (googleIsConnected()) {
    if (driveReady()) return `${message} Saving to Google Drive.`;
    return `${message} Google sign-in expired — downloading a local backup instead.`;
  }
  return `${message} Backup downloading.`;
}

/* ---------- Toasts ---------- */
function toast(message, icon = 'check') {
  const region = $('toastRegion');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<svg class="icon"><use href="#i-${icon}"></use></svg><span>${esc(message)}</span>`;
  region.appendChild(el);
  while (region.children.length > 3) region.firstElementChild.remove();
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  }, 3800);
}
