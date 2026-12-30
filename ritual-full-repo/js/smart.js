/* Ritual — smart input: reads informal text for habits, profile info, and check-ins */

const SMART_WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const SMART_STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'at', 'by', 'with', 'my', 'your',
  'me', 'i', 'im', 'am', 'is', 'it', 'this', 'that', 'every', 'each', 'day', 'daily', 'week',
  'weekly', 'times', 'time', 'once', 'twice', 'per', 'days', 'mins', 'minutes', 'min', 'hrs',
  'hours', 'more', 'some', 'least', 'do', 'go', 'off', 'up', 'as', 'just', 'have', 'done',
  'check', 'checked', 'mark', 'tick', 'ticked', 'complete', 'completed', 'finished', 'today',
  'already', 'habit', 'new'
]);

const SMART_HABIT_ICONS = [
  { re: /\b(water|hydrat\w*|drink\w*|h2o)\b/, emoji: '💧', color: '#3b9ab8' },
  { re: /\b(read\w*|book|pages?|novel)\b/, emoji: '📖', color: '#d68a2e' },
  { re: /\b(run|jog\w*|sprint\w*|cardio)\b/, emoji: '🏃', color: '#e8663d' },
  { re: /\b(gym|lift\w*|weights?|strength|push ?ups?|work ?out\w*|workout\w*|exercise)\b/, emoji: '🏋️', color: '#7657d6' },
  { re: /\b(walk\w*|steps?|10k)\b/, emoji: '🚶', color: '#3b8f6b' },
  { re: /\b(sleep\w*|bed|nap|wake)\b/, emoji: '🌙', color: '#7657d6' },
  { re: /\b(eat\w*|fruit|veg\w*|salad|breakfast|meal|cook\w*|food)\b/, emoji: '🥗', color: '#d68a2e' },
  { re: /\b(meditat\w*|yoga|breath\w*|stretch\w*|calm|mindful\w*)\b/, emoji: '🧘', color: '#3b8f6b' },
  { re: /\b(writ\w*|journal\w*|diary|note)\b/, emoji: '✍️', color: '#3b8f6b' },
  { re: /\b(study|learn\w*|code|coding|vocab\w*|language|math|revis\w*)\b/, emoji: '🧠', color: '#4f7fd6' },
  { re: /\b(clean\w*|tidy|wash\w*|dishes|laundry|room)\b/, emoji: '🧹', color: '#8a6a4f' },
  { re: /\b(pills?|vitamins?|meds?|medicine|tablets?)\b/, emoji: '💊', color: '#c9527c' },
  { re: /\b(bike|cycl\w*)\b/, emoji: '🚲', color: '#3b9ab8' },
  { re: /\b(draw\w*|paint\w*|sketch\w*|art)\b/, emoji: '🎨', color: '#c9527c' },
  { re: /\b(plant|garden\w*)\b/, emoji: '🪴', color: '#3b8f6b' },
  { re: /\b(smile|gratitude|thank\w*|happy|kind)\b/, emoji: '😊', color: '#f0a020' },
  { re: /\b(sun|sunlight|morning walk|daylight)\b/, emoji: '☀️', color: '#f0a020' },
  { re: /\b(no sugar|quit|less sugar|no smoke|stop smoking|no junk|no fast food)\b/, emoji: '🚫', color: '#c9527c' }
];
const SMART_DEFAULT_ICON = { emoji: '✨', color: '#4f7fd6' };

const SMART_ACTIVITY_LABELS = { sedentary: 'Mostly sitting', light: 'Light movement', moderate: 'Active most days', high: 'Very active' };
const SMART_GOAL_LABELS = { lose: 'Lose weight', maintain: 'Stay healthy', gain: 'Gain weight or muscle', habits: 'Build habits' };

let smartPending = null;

function smartClean(text) {
  return String(text || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
}

/* ---------- Frequency ---------- */
function smartFrequency(t) {
  if (/\b(?:every other day|alternate days?|every 2 days)\b/.test(t)) return 4;
  if (/\b(?:weekends? only|on weekends?|weekends?)\b/.test(t)) return 2;
  if (/\b(?:weekdays?|work ?days?|mon(?:day)?\s*(?:-|to|through)\s*fri(?:day)?)\b/.test(t)) return 5;
  if (/\b(?:once a week|1\s*(?:time|x|day)?\s*(?:a|per|each|\/)?\s*week|weekly)\b/.test(t)) return 1;
  if (/\b(?:twice a week|2\s*(?:times?|x|days?)?\s*(?:a|per|each|\/)?\s*week)\b/.test(t)) return 2;
  const m = t.match(/\b(\d|one|two|three|four|five|six)\s*(?:times?|x|days?)?\s*(?:a|per|each|\/)\s*week\b/);
  if (m) {
    const n = SMART_WORD_NUM[m[1]] || Number(m[1]);
    if (n >= 1 && n <= 7) return n;
  }
  const mx = t.match(/\b(\d)\s*x\b/);
  if (mx) {
    const n = Number(mx[1]);
    if (n >= 1 && n <= 7) return n;
  }
  if (/\b(?:every ?day|everyday|daily|every single day|7 days)\b/.test(t)) return 7;
  return 0;
}

/* ---------- Habit name, icon, frequency ---------- */
function smartHabitName(raw) {
  let s = smartClean(raw).replace(/[.!?]+$/g, '');
  const fills = [
    /^(?:hey|hi|hello|yo|ok|okay|please|pls)[\s,]+/,
    /^(?:can|could|would|will) you\s+/,
    /^help me\s+/,
    /^(?:please\s+)?(?:remind me|remind)\s+(?:to\s+)?/,
    /^i\s+(?:really\s+)?(?:want|wanna|need|should|would like|'d like|'d love|would love)\s+(?:to\s+)?/,
    /^(?:i'm|im|i am)\s+(?:trying|going)\s+to\s+/,
    /^(?:gonna|going to|gotta|have to|try to|trying to)\s+/,
    /^(?:add|create|make|set up|set|start|track|log|new)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:new\s+)?(?:habit\s*[:\-]?\s*)?/,
    /^(?:a|an|the)\s+(?:new\s+)?habit\s*[:\-]?\s*/
  ];
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    fills.forEach((rx) => {
      const next = s.replace(rx, '');
      if (next !== s) { s = next; changed = true; }
    });
    if (!changed) break;
  }
  s = s
    .replace(/\b(?:every ?other day|alternate days?|every 2 days)\b/g, ' ')
    .replace(/\b(?:weekends? only|on weekends?|weekends?)\b/g, ' ')
    .replace(/\b(?:weekdays?|work ?days?)\b/g, ' ')
    .replace(/\b(?:once|twice|\d|one|two|three|four|five|six)\s*(?:times?|x|days?)?\s*(?:a|per|each|\/)\s*week\b/g, ' ')
    .replace(/\b\d\s*x\b/g, ' ')
    .replace(/\b(?:every ?day|everyday|daily|weekly|every single day)\b/g, ' ')
    .replace(/\b(?:a|per|each)\s*week\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;\-–]+|[\s,:;\-–]+$/g, '')
    .replace(/^i\s+/, '');
  if (s.length < 2) s = String(raw || '').trim();
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return s.slice(0, 40);
}

function smartHabit(raw, t) {
  const text = t || smartClean(raw);
  const target = smartFrequency(text) || 7;
  const icon = SMART_HABIT_ICONS.find((x) => x.re.test(text)) || SMART_DEFAULT_ICON;
  let score = 0;
  if (/^(?:add|create|new habit|remind me|remind|track|log|set up)\b/.test(text)) score += 2;
  if (/^(?:i want|i wanna|i need|i should|i'd like|i would like|help me|gonna|going to|gotta|try to|please|start)\b/.test(text)) score += 1;
  if (smartFrequency(text)) score += 2;
  if (icon !== SMART_DEFAULT_ICON) score += 2;
  if (/\b(habit|routine)\b/.test(text)) score += 1;
  if (/\?\s*$/.test(text) || /^(?:how|what|why|when|where|who|which|is|are|does|do|can|could|should|would|will)\b/.test(text)) score = 0;
  return { name: smartHabitName(raw), emoji: icon.emoji, color: icon.color, target, confidence: score };
}

/* ---------- Profile info in informal words ---------- */
function smartProfile(t) {
  const updates = {};
  let m;
  m = t.match(/\b(\d)\s*(?:'|ft|feet|foot)\s*(\d{1,2})?\s*(?:"|''|in|inch(?:es)?)?/);
  if (m) {
    const cm = Math.round((Number(m[1]) * 12 + (Number(m[2]) || 0)) * 2.54);
    if (cm >= 100 && cm <= 250) updates.height = cm;
  }
  if (!updates.height) {
    m = t.match(/\b(\d{2,3}(?:\.\d+)?)\s*(?:cm|centimet(?:er|re)s?)\b/);
    if (m) { const cm = Math.round(Number(m[1])); if (cm >= 100 && cm <= 250) updates.height = cm; }
  }
  if (!updates.height) {
    m = t.match(/\b([1-2](?:\.\d{1,2})?)\s*(?:m|meters?|metres?)\b/);
    if (m) { const cm = Math.round(Number(m[1]) * 100); if (cm >= 100 && cm <= 250) updates.height = cm; }
  }
  if (!updates.height) {
    m = t.match(/\b(?:height|tall)\s*(?:is|=|:)?\s*(\d{2,3})\b/);
    if (m) { const cm = Math.round(Number(m[1])); if (cm >= 100 && cm <= 250) updates.height = cm; }
  }

  m = t.match(/\b(\d{2,3}(?:\.\d)?)\s*(?:kg|kgs|kilos?|kilograms?)\b/);
  if (m) { const w = Number(m[1]); if (w >= 30 && w <= 350) updates.weight = Math.round(w * 10) / 10; }
  if (!updates.weight) {
    m = t.match(/\b(\d{2,3}(?:\.\d)?)\s*(?:lbs?|pounds?)\b/);
    if (m) { const w = Math.round(Number(m[1]) * 0.4536 * 10) / 10; if (w >= 30 && w <= 350) updates.weight = w; }
  }
  if (!updates.weight) {
    m = t.match(/\b(?:weigh|weight)\s*(?:is|=|:|about|around)?\s*(\d{2,3}(?:\.\d)?)\b/);
    if (m) { const w = Number(m[1]); if (w >= 30 && w <= 350) updates.weight = w; }
  }

  m = t.match(/\b(\d{1,2})\s*(?:yo|y\/o|years? old|yrs? old|year old)\b/);
  if (!m) m = t.match(/\b(?:age|aged)\s*(?:is|=|:)?\s*(\d{1,2})\b/);
  if (!m) m = t.match(/\b(\d{1,2})\s*(?:guy|boy|man|male|girl|woman|female|lady)\b/);
  if (!m) m = t.match(/\b(?:i am|i'm|im)\s+(?:a\s+)?(\d{1,2})\b(?!\s*(?:cm|kg|kgs?|lbs?|kilos?|'|ft|feet|m\b|times|x\b|%|am\b|pm\b|min))/);
  if (m) { const a = Number(m[1]); if (a >= 10 && a <= 110) updates.age = a; }

  if (/\b(?:female|woman|girl|gal|lady|feminine|miss|mrs)\b/.test(t)) updates.sex = 'female';
  else if (/\b(?:male|man|boy|guy|dude|gentleman|masculine)\b/.test(t)) updates.sex = 'male';

  if (/\b(?:sedentary|sit(?:ting)? all day|desk job|mostly sit|no exercise|lazy|couch)\b/.test(t)) updates.activity = 'sedentary';
  else if (/\b(?:very active|athlete|athletic|train every day|intense|high activity)\b/.test(t)) updates.activity = 'high';
  else if (/\b(?:gym|work ?out|workout|exercise|run(?:ning)?|sport|active|training|lift)\b/.test(t)) updates.activity = 'moderate';
  else if (/\b(?:light|walk a lot|some walking|casual)\b/.test(t)) updates.activity = 'light';

  if (/\b(?:lose|losing|slim|slim down|drop fat|burn fat|cut fat|weight loss|fat loss|diet)\b/.test(t)) updates.goal = 'lose';
  else if (/\b(?:gain|bulk|muscle|bigger|mass|gaining)\b/.test(t)) updates.goal = 'gain';
  else if (/\b(?:build habits?|habits?|routine|consistent|consistency)\b/.test(t)) updates.goal = 'habits';
  else if (/\b(?:stay healthy|healthy|maintain|fit|balanced)\b/.test(t)) updates.goal = 'maintain';

  return { updates };
}

function smartProfileSummary(updates) {
  const out = [];
  if (updates.height != null) out.push(`Height: ${updates.height} cm`);
  if (updates.weight != null) out.push(`Weight: ${updates.weight} kg`);
  if (updates.age != null) out.push(`Age: ${updates.age}`);
  if (updates.sex) out.push(`Sex: ${updates.sex === 'male' ? 'Male' : 'Female'}`);
  if (updates.activity) out.push(`Activity: ${SMART_ACTIVITY_LABELS[updates.activity] || updates.activity}`);
  if (updates.goal) out.push(`Goal: ${SMART_GOAL_LABELS[updates.goal] || updates.goal}`);
  return out;
}

/* ---------- "done water" style check-in commands ---------- */
function smartCheckIntent(t) {
  if (!account) return null;
  if (/\?\s*$/.test(t) || /^(?:did|have|was|were|am|is|do|does)\b/.test(t)) return null;
  const rx = /\b(?:done|check|checked|complete|completed|did|finished|tick|ticked|mark|i\s+(?:drank|ate|ran|walked|read|did|went|slept|finished|completed|exercised|worked out|studied|cleaned|meditated))\b/;
  if (!rx.test(t)) return null;
  const cleaned = t.replace(/\b(?:check(?:ed)?(?:\s*off)?|mark|tick(?:ed)?|done|complete[dt]?|finished|i|have|just|already|today|my|the|a|an|habit|as|off|did|drank|ate|ran|walked|read|went|slept|exercised|worked out|studied|cleaned|meditated|it|up)\b/g, ' ');
  const tokens = cleaned.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !SMART_STOP.has(w));
  let best = null;
  let bestScore = 0;
  account.habits.forEach((h) => {
    const words = smartClean(h.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !SMART_STOP.has(w));
    let score = 0;
    words.forEach((w) => {
      if (tokens.some((tok) => tok === w || (w.length >= 4 && tok.startsWith(w.slice(0, 4))) || (tok.length >= 4 && w.startsWith(tok.slice(0, 4))))) score += 1;
    });
    if (score > bestScore) { bestScore = score; best = h; }
  });
  if (best && bestScore > 0) return { habit: best };
  return { intent: true };
}

/* ---------- One entry point for all text ---------- */
function smartAnalyze(text, opts) {
  const raw = String(text || '').trim();
  if (!raw) return { kind: 'empty' };
  const t = smartClean(raw);
  const check = smartCheckIntent(t);
  if (check) {
    if (check.habit) return { kind: 'check', habit: check.habit, done: isDone(check.habit.id, todayKey()) };
    return { kind: 'check-miss' };
  }
  const prof = smartProfile(t);
  const hab = smartHabit(raw, t);
  const strong = ['height', 'weight', 'age', 'sex'].filter((k) => prof.updates[k] != null).length;
  const weak = ['activity', 'goal'].filter((k) => prof.updates[k] != null).length;
  if (strong >= 1) return { kind: 'profile', updates: prof.updates };
  if (weak >= 1 && hab.confidence < 3) return { kind: 'profile', updates: prof.updates };
  const min = opts && opts.minConfidence != null ? opts.minConfidence : 1;
  if (hab.confidence >= min) return { kind: 'habit', habit: hab };
  return { kind: 'unknown' };
}

/* ---------- Apply (only after the user presses the button) ---------- */
function smartActionLabel(p) {
  if (!p) return 'Confirm';
  if (p.kind === 'habit') return `Add "${p.habit.name}"`;
  if (p.kind === 'profile') return 'Save to profile';
  if (p.kind === 'check') return `Check in "${p.habitName}"`;
  return 'Confirm';
}

function applySmartPending(p) {
  if (!p || !account) return false;
  if (p.kind === 'habit') {
    const name = String((p.habit && p.habit.name) || '').trim().slice(0, 40);
    if (!name) return false;
    if (hasHabitNamed(name)) {
      toast(`"${name}" is already in your habits.`, 'check');
      return false;
    }
    const id = newId('h');
    account.habits.push({
      id, name,
      emoji: (p.habit && p.habit.emoji) || '✨',
      color: (p.habit && p.habit.color) || HABIT_COLORS[0],
      target: clamp(Number(p.habit && p.habit.target) || 7, 1, 7),
      createdAt: todayKey(),
      order: account.habits.length
    });
    account.checkins[id] = {};
    saveAccounts();
    renderAll();
    commit('habit-added', { delay: 300 });
    toast(withBackup(`"${name}" added.`), 'plus');
    if (typeof playSuccess === 'function') {
      playSuccess();
      if (typeof speak === 'function') speak(`${name} added.`);
    }
    return true;
  }
  if (p.kind === 'profile') {
    account.profile = sanitizeProfile({ ...(account.profile || {}), ...(p.updates || {}) });
    saveAccounts();
    renderAll();
    if (typeof syncSettingsControls === 'function') syncSettingsControls();
    commit('profile-updated', { delay: 300 });
    toast(withBackup('Profile updated from your words.'), 'check');
    if (typeof playSuccess === 'function') {
      playSuccess();
      if (typeof speak === 'function') speak('Saved to your profile.');
    }
    return true;
  }
  if (p.kind === 'check') {
    const h = account.habits.find((x) => x.id === p.habitId);
    if (!h) return false;
    if (isDone(h.id, todayKey())) {
      toast(`"${h.name}" is already checked off today.`, 'check');
      return false;
    }
    toggleHabit(h.id);
    return true;
  }
  return false;
}

/* ---------- Smart input card on Today ---------- */
function showSmartResult(html) {
  const box = $('smartResult');
  if (!box) return;
  box.hidden = !html;
  box.innerHTML = html || '';
}

function handleSmartSubmit(event) {
  event.preventDefault();
  if (!account) return;
  const input = $('smartInput');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const res = smartAnalyze(text);
  smartPending = null;
  if (typeof playPop === 'function') playPop();
  if (res.kind === 'habit') {
    smartPending = { kind: 'habit', habit: res.habit };
    showSmartResult(`<div class="smart-preview">
      <span class="habit-icon" style="--habit-soft:${rgba(res.habit.color, 0.16)}" aria-hidden="true">${esc(res.habit.emoji)}</span>
      <div class="smart-preview-body"><strong>${esc(res.habit.name)}</strong><span>${esc(goalLabel(res.habit.target))} · new habit</span></div>
      <div class="smart-actions"><button class="btn btn-primary btn-small" type="button" data-smart-act="apply">Add habit</button><button class="btn btn-ghost btn-small" type="button" data-smart-act="clear">No, thanks</button></div>
    </div>`);
    return;
  }
  if (res.kind === 'profile') {
    smartPending = { kind: 'profile', updates: res.updates };
    const chips = smartProfileSummary(res.updates).map((x) => `<span class="smart-chip">${esc(x)}</span>`).join('');
    showSmartResult(`<div class="smart-preview is-col">
      <div class="smart-preview-body"><strong>Your details</strong><span>Ritual read these from your words. Nothing changed yet.</span></div>
      <div class="smart-chips">${chips}</div>
      <div class="smart-actions"><button class="btn btn-primary btn-small" type="button" data-smart-act="apply">Save to profile</button><button class="btn btn-ghost btn-small" type="button" data-smart-act="clear">No, thanks</button></div>
    </div>`);
    return;
  }
  if (res.kind === 'check') {
    if (res.done) {
      showSmartResult(`<div class="smart-preview">
        <span class="habit-icon" aria-hidden="true">✅</span>
        <div class="smart-preview-body"><strong>${esc(res.habit.name)}</strong><span>Already checked off today. Nice.</span></div>
      </div>`);
      return;
    }
    smartPending = { kind: 'check', habitId: res.habit.id, habitName: res.habit.name };
    showSmartResult(`<div class="smart-preview">
      <span class="habit-icon" style="--habit-soft:${rgba(res.habit.color, 0.16)}" aria-hidden="true">${esc(res.habit.emoji)}</span>
      <div class="smart-preview-body"><strong>${esc(res.habit.name)}</strong><span>Check this habit in for today?</span></div>
      <div class="smart-actions"><button class="btn btn-primary btn-small" type="button" data-smart-act="apply">Check in</button><button class="btn btn-ghost btn-small" type="button" data-smart-act="clear">No, thanks</button></div>
    </div>`);
    return;
  }
  if (res.kind === 'check-miss') {
    showSmartResult('<p class="smart-hint">I could not find that habit in your list. Try “add … daily” to make it first, or “done water” for a habit you have.</p>');
    return;
  }
  showSmartResult('<p class="smart-hint">I did not catch that. Try “drink 2L water every day”, “im 175cm 70kg 22 guy”, or “done water”.</p>');
}

function initSmart() {
  const form = $('smartForm');
  if (form) form.addEventListener('submit', handleSmartSubmit);
  const card = $('smartCard');
  if (!card) return;
  card.addEventListener('click', (event) => {
    const tryBtn = event.target.closest('[data-smart-try]');
    if (tryBtn) {
      const input = $('smartInput');
      if (input) {
        input.value = tryBtn.dataset.smartTry || '';
        handleSmartSubmit(new Event('submit', { cancelable: true }));
      }
      return;
    }
    const act = event.target.closest('[data-smart-act]');
    if (!act) return;
    if (act.dataset.smartAct === 'clear') {
      smartPending = null;
      showSmartResult('');
      return;
    }
    if (act.dataset.smartAct === 'apply' && smartPending) {
      const p = smartPending;
      smartPending = null;
      const ok = applySmartPending(p);
      if (ok) {
        showSmartResult('');
        const input = $('smartInput');
        if (input) input.value = '';
      }
    }
  });
}

/* ---------- Coach chat bridge ---------- */
function smartCoachIntercept(text) {
  if (!account) return null;
  const res = smartAnalyze(text, { minConfidence: 3 });
  if (res.kind === 'check') {
    if (res.done) return { reply: `"${res.habit.name}" is already checked off today.` };
    return {
      reply: `I read that as: check off "${res.habit.name}". Press the button to add it to today.`,
      pending: { kind: 'check', habitId: res.habit.id, habitName: res.habit.name }
    };
  }
  if (res.kind === 'check-miss') {
    return { reply: 'I could not match that to one of your habits. Try “add … daily” first, then check it off.' };
  }
  if (res.kind === 'profile') {
    const labels = smartProfileSummary(res.updates);
    return {
      reply: `I read: ${labels.join(', ')}. Press the button to save this to your profile.`,
      pending: { kind: 'profile', updates: res.updates }
    };
  }
  if (res.kind === 'habit') {
    return {
      reply: `I read that as a habit: "${res.habit.name}", ${goalLabel(res.habit.target).toLowerCase()}. Press the button to add it.`,
      pending: { kind: 'habit', habit: res.habit }
    };
  }
  return null;
}

function applySmartChatApply(index, dismiss) {
  const i = Number(index);
  const m = Array.isArray(coachChat) ? coachChat[i] : null;
  if (!m || !m.smart) return;
  const pending = m.smart;
  m.smart = null;
  if (!dismiss) applySmartPending(pending);
  if (typeof renderCoach === 'function') renderCoach();
}
