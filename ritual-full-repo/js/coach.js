/* Ritual — personal coach: profile, 3D avatar, and simple local advice */

let coachChat = [];

const COACH_ACTIVITY = {
  sedentary: { label: 'Mostly sitting', factor: 1.2, steps: 6000, minutes: 120 },
  light: { label: 'Light movement', factor: 1.375, steps: 8000, minutes: 150 },
  moderate: { label: 'Active most days', factor: 1.55, steps: 10000, minutes: 210 },
  high: { label: 'Very active', factor: 1.725, steps: 12000, minutes: 300 }
};
const COACH_GOALS = {
  lose: { label: 'Lose weight', adjust: -400 },
  maintain: { label: 'Stay healthy', adjust: 0 },
  gain: { label: 'Gain weight or muscle', adjust: 300 },
  habits: { label: 'Build habits', adjust: 0 }
};
const COACH_HABITS = {
  water: { name: 'Drink 8 glasses of water', emoji: '💧', color: '#3b9ab8', target: 7 },
  walk: { name: 'Evening walk', emoji: '🚶', color: '#3b8f6b', target: 4 },
  move: { name: 'Move your body', emoji: '🏃', color: '#e8663d', target: 4 },
  strength: { name: 'Strength training', emoji: '🏋️', color: '#7657d6', target: 3 },
  food: { name: 'Eat one fruit a day', emoji: '🍎', color: '#d68a2e', target: 5 },
  sleep: { name: 'Sleep before 11 pm', emoji: '🌙', color: '#7657d6', target: 5 },
  write: { name: 'Write one line', emoji: '✍️', color: '#3b8f6b', target: 3 },
  stretch: { name: 'Evening stretch', emoji: '🧘', color: '#3b8f6b', target: 3 }
};

function resetCoach() { coachChat = []; }

function coachProfile() {
  return account && account.profile ? account.profile : sanitizeProfile(null);
}

function coachDisplayName() {
  return (account && (account.settings.displayName || account.name)) || 'friend';
}

function coachNumbers() {
  const p = coachProfile();
  const height = Number(p.height) || 0;
  const weight = Number(p.weight) || 0;
  const age = Number(p.age) || 0;
  const sex = p.sex || 'other';
  const act = COACH_ACTIVITY[p.activity] || COACH_ACTIVITY.light;
  const goal = COACH_GOALS[p.goal] || COACH_GOALS.maintain;
  const hasBmi = height >= 100 && weight >= 30;
  const bmi = hasBmi ? weight / Math.pow(height / 100, 2) : null;
  let bmiLabel = '';
  if (bmi != null) {
    if (bmi < 18.5) bmiLabel = 'Under the healthy range';
    else if (bmi < 25) bmiLabel = 'Healthy range';
    else if (bmi < 30) bmiLabel = 'Above the healthy range';
    else bmiLabel = 'High range';
  }
  let bmr = null;
  if (weight >= 30 && height >= 100 && age >= 10) {
    const base = 10 * weight + 6.25 * height - 5 * age;
    if (sex === 'male') bmr = base + 5;
    else if (sex === 'female') bmr = base - 161;
    else bmr = base - 78;
  }
  const tdee = bmr != null ? bmr * act.factor : null;
  const target = tdee != null ? Math.max(1200, Math.round((tdee + goal.adjust) / 10) * 10) : null;
  const water = weight >= 30 ? Math.round(weight * 0.033 * 10) / 10 : null;
  const glasses = water != null ? Math.max(1, Math.round(water / 0.25)) : null;
  return { p, height, weight, age, sex, act, goal, hasBmi, bmi, bmiLabel, bmr, tdee, target, water, glasses };
}

function coachBmiText(v) { return String(Math.round(v * 10) / 10); }

function hasHabitNamed(name) {
  const key = String(name || '').toLowerCase();
  return Boolean(account && account.habits.some((h) => String(h.name).toLowerCase() === key));
}

function coachHabitHint(habit) {
  return hasHabitNamed(habit.name)
    ? `"${habit.name}" is already one of your habits.`
    : `"${habit.name}" is a good habit to add. Use the button in the suggestions below.`;
}

/* ---------- Advice built from the profile and habit data ---------- */
function coachPlan() {
  const n = coachNumbers();
  const items = [];
  if (!n.hasBmi || !n.age) {
    items.push({
      icon: '📝',
      title: 'Add your height, weight, and age',
      text: 'Fill in the details on the left. Your coach uses them to work out your BMI, your daily energy, and how much water you need.'
    });
    if (!n.hasBmi) return items;
  }

  if (n.hasBmi) {
    let text;
    let habit;
    let healthy = false;
    if (n.bmi < 18.5) {
      text = `Your BMI is ${coachBmiText(n.bmi)}. That is under the healthy range (18.5 to 25). Add one extra snack each day and a strength habit twice a week. Change slowly, and talk to a doctor if you lose weight without trying.`;
      habit = COACH_HABITS.strength;
    } else if (n.bmi < 25) {
      healthy = true;
      text = `Your BMI is ${coachBmiText(n.bmi)}. That is in the healthy range (18.5 to 25). Keep it steady with about ${n.act.minutes} minutes of movement a week and ${n.act.steps.toLocaleString()} steps a day.`;
      habit = COACH_HABITS.walk;
    } else {
      text = `Your BMI is ${coachBmiText(n.bmi)}. That is above the healthy range (25). A small step helps: add 10 minutes of walking each day and make a gentle 300 to 500 kcal gap. Ask a doctor before a big change.`;
      habit = COACH_HABITS.walk;
    }
    items.push({ icon: healthy ? '✅' : '⚖️', title: 'Weight and BMI', text, habit });
  }

  if (n.target != null) {
    const gap = { lose: 'a gentle gap below what you use', gain: 'a small extra above what you use' }[n.p.goal] || 'about what you use';
    items.push({
      icon: '🍎',
      title: 'Food and energy',
      text: `Your body uses about ${Math.round(n.bmr)} kcal at rest and about ${Math.round(n.tdee)} kcal with your activity. For your goal (${n.goal.label}), aim for about ${n.target} kcal a day, ${gap}. Fill most of it with vegetables, fruit, beans, and protein.`,
      habit: n.p.goal === 'gain' ? COACH_HABITS.strength : COACH_HABITS.food
    });
  }

  if (n.water != null) {
    items.push({
      icon: '💧',
      title: 'Water',
      text: `Your weight suggests about ${n.water} L of water a day. That is about ${n.glasses} glasses of 250 ml. Drink one glass with each meal.`,
      habit: COACH_HABITS.water
    });
  }

  items.push({
    icon: '🏃',
    title: 'Movement',
    text: `Aim for about ${n.act.minutes} minutes of movement a week and ${n.act.steps.toLocaleString()} steps a day. Short walks count too.`,
    habit: n.act.factor >= 1.55 ? COACH_HABITS.stretch : COACH_HABITS.move
  });

  items.push({
    icon: '🌙',
    title: 'Sleep',
    text: 'Most adults need 7 to 9 hours of sleep. Go to bed and wake up at the same time each day. Stop screens 30 minutes before bed.',
    habit: COACH_HABITS.sleep
  });

  const st = dayStats(todayKey());
  const ps = perfectStreak();
  let habitText = `You have ${account.habits.length} ${account.habits.length === 1 ? 'habit' : 'habits'}. Today you checked off ${st.done} of ${st.total}.`;
  if (ps.current > 0) {
    habitText += ` Your perfect-day streak is ${ps.current} ${ps.current === 1 ? 'day' : 'days'}. Keep it going.`;
  } else {
    habitText += ' Check off all your habits in one day to start a perfect-day streak.';
  }
  if (account.habits.length === 0) habitText += ' Start with one small habit you can repeat tomorrow.';
  items.push({
    icon: '🔥',
    title: 'Your habits',
    text: habitText,
    habit: account.habits.length < 3 ? COACH_HABITS.write : null
  });

  return items;
}

/* ---------- Rendering ---------- */
function renderCoachMetrics() {
  const wrap = $('coachMetrics');
  if (!wrap) return;
  const n = coachNumbers();
  wrap.innerHTML = `
    <div class="coach-metric">
      <span class="coach-metric-label">BMI</span>
      <strong>${n.hasBmi ? coachBmiText(n.bmi) : '—'}</strong>
      <span class="coach-metric-note">${n.hasBmi ? n.bmiLabel : 'Add height and weight'}</span>
    </div>
    <div class="coach-metric">
      <span class="coach-metric-label">Daily energy</span>
      <strong>${n.target != null ? n.target.toLocaleString() : '—'}${n.target != null ? ' kcal' : ''}</strong>
      <span class="coach-metric-note">${n.target != null ? `Goal: ${n.goal.label.toLowerCase()}` : 'Add height, weight, and age'}</span>
    </div>
    <div class="coach-metric">
      <span class="coach-metric-label">Water</span>
      <strong>${n.water != null ? `${n.water} L` : '—'}</strong>
      <span class="coach-metric-note">${n.water != null ? `About ${n.glasses} glasses a day` : 'Add your weight'}</span>
    </div>
    <div class="coach-metric">
      <span class="coach-metric-label">Steps</span>
      <strong>${n.act.steps.toLocaleString()}</strong>
      <span class="coach-metric-note">Steps a day for your activity</span>
    </div>`;
}

function renderCoachAdvice() {
  const wrap = $('coachAdvice');
  if (!wrap) return;
  const items = coachPlan();
  wrap.innerHTML = items.map((it) => {
    let action = '';
    if (it.habit) {
      const h = it.habit;
      action = hasHabitNamed(h.name)
        ? '<span class="coach-have"><svg class="icon"><use href="#i-check"></use></svg>In your habits</span>'
        : `<button class="btn btn-primary btn-small" type="button" data-action="coach-add-habit" data-name="${esc(h.name)}" data-emoji="${esc(h.emoji)}" data-color="${esc(h.color)}" data-target="${h.target}"><svg class="icon"><use href="#i-plus"></use></svg>Add "${esc(h.name)}"</button>`;
    }
    return `<article class="coach-card">
      <span class="coach-card-icon" aria-hidden="true">${it.icon}</span>
      <div class="coach-card-body">
        <h4>${esc(it.title)}</h4>
        <p>${esc(it.text)}</p>
        ${action ? `<div class="coach-card-action">${action}</div>` : ''}
      </div>
    </article>`;
  }).join('');
}

function coachGreeting() {
  const n = coachNumbers();
  const name = coachDisplayName();
  if (!n.hasBmi || !n.age) {
    return `Hi ${name}. I am your Ritual coach. Add your height, weight, and age on the left, then I can build a simple plan for you.`;
  }
  return `Hi ${name}. I read your numbers: BMI ${coachBmiText(n.bmi)} (${n.bmiLabel.toLowerCase()}), about ${n.target} kcal and ${n.water} L of water a day. Ask me about weight, food, water, movement, sleep, or habits.`;
}

function coachBubbleText() {
  const last = [...coachChat].reverse().find((m) => m.role === 'coach');
  const text = last ? last.text : null;
  if (text) return text.length > 150 ? `${text.slice(0, 147)}...` : text;
  const n = coachNumbers();
  const name = coachDisplayName();
  if (!n.hasBmi || !n.age) return `Hi ${name}! Add your details and I will build your plan.`;
  return `Hi ${name}! Your BMI is ${coachBmiText(n.bmi)}. Ask me anything.`;
}

function renderCoachChat() {
  const rows = [`<div class="coach-msg is-coach">${esc(coachGreeting())}</div>`];
  coachChat.forEach((m, i) => {
    rows.push(`<div class="coach-msg ${m.role === 'user' ? 'is-user' : 'is-coach'}">${esc(m.text)}</div>`);
    if (m.role === 'coach' && m.smart) {
      const label = typeof smartActionLabel === 'function' ? smartActionLabel(m.smart) : 'Confirm';
      rows.push(`<div class="coach-msg-actions"><button class="btn btn-primary btn-small" type="button" data-action="smart-chat-apply" data-index="${i}">${esc(label)}</button><button class="btn btn-ghost btn-small" type="button" data-action="smart-chat-dismiss" data-index="${i}">No, thanks</button></div>`);
    }
    if (m.role === 'coach' && m.search) {
      rows.push(`<div class="coach-msg-actions"><a class="btn btn-ghost btn-small" href="https://www.google.com/search?q=${encodeURIComponent(m.search)}" target="_blank" rel="noopener">Search Google</a></div>`);
    }
  });
  const html = rows.join('');
  ['coachChat', 'coachDockChat'].forEach((id) => {
    const box = $(id);
    if (!box) return;
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
  });
  ['coachBubble', 'coachDockBubble'].forEach((id) => {
    const el = $(id);
    if (el) el.textContent = coachBubbleText();
  });
}

function renderCoach() {
  if (!account) return;
  if (!account.profile) account.profile = sanitizeProfile(null);
  const p = account.profile;
  const setVal = (id, val) => {
    const el = $(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  setVal('coachHeight', p.height ? String(p.height) : '');
  setVal('coachWeight', p.weight ? String(p.weight) : '');
  setVal('coachAge', p.age ? String(p.age) : '');
  setVal('coachSex', p.sex);
  setVal('coachActivity', p.activity);
  setVal('coachGoal', p.goal);
  renderCoachMetrics();
  renderCoachAdvice();
  renderCoachChat();
}

/* ---------- Events ---------- */
function updateProfileFromForm() {
  if (!account) return;
  account.profile = sanitizeProfile({
    height: $('coachHeight') ? $('coachHeight').value : '',
    weight: $('coachWeight') ? $('coachWeight').value : '',
    age: $('coachAge') ? $('coachAge').value : '',
    sex: $('coachSex') ? $('coachSex').value : 'other',
    activity: $('coachActivity') ? $('coachActivity').value : 'light',
    goal: $('coachGoal') ? $('coachGoal').value : 'maintain'
  });
  saveAccounts();
  renderCoach();
  if (typeof applySettingsLook === 'function') applySettingsLook();
  if (typeof renderTopHumanAvatar === 'function') renderTopHumanAvatar();
}

function addCoachHabit(btn) {
  if (!account || !btn) return;
  const name = String(btn.dataset.name || '').trim().slice(0, 40);
  if (!name) return;
  if (hasHabitNamed(name)) {
    toast('That habit is already in your list.', 'check');
    return;
  }
  account.habits.push({
    id: newId('h'),
    name,
    emoji: btn.dataset.emoji || '✨',
    color: btn.dataset.color || HABIT_COLORS[0],
    target: Math.min(7, Math.max(1, Number(btn.dataset.target) || 7)),
    createdAt: todayKey(),
    order: account.habits.length
  });
  saveAccounts();
  renderAll();
  toast(`Added "${name}" to your habits.`, 'check');
}

/* ---------- Chat replies ---------- */
function coachReply(question) {
  const q = String(question || '').toLowerCase();
  const n = coachNumbers();
  const name = coachDisplayName();
  if (/^(hi|hey|hello|yo)\b/.test(q.trim())) {
    return `Hi ${name}. Ask me about weight, food, water, movement, sleep, or habits.`;
  }
  if (!n.hasBmi || !n.age) {
    return 'I need your height, weight, and age first. Add them on the left, then ask me again.';
  }
  if (/water|drink|hydrat|glass|thirsty/.test(q)) {
    return `Aim for about ${n.water} L of water a day. That is about ${n.glasses} glasses of 250 ml. Drink one glass with each meal. ${coachHabitHint(COACH_HABITS.water)}`;
  }
  if (/calorie|kcal|energy|food|eat|diet|meal|snack|hungry/.test(q)) {
    return `Your body uses about ${Math.round(n.tdee)} kcal a day. For your goal (${n.goal.label}), aim for about ${n.target} kcal. Fill most of it with vegetables, fruit, beans, and protein.`;
  }
  if (/bmi|weight|kg|fat|slim|heavy|thin/.test(q)) {
    if (n.bmi < 18.5) return `Your BMI is ${coachBmiText(n.bmi)}. That is under the healthy range. Add one extra snack each day and a strength habit twice a week. Change slowly, and talk to a doctor if you lose weight without trying.`;
    if (n.bmi < 25) return `Your BMI is ${coachBmiText(n.bmi)}. That is in the healthy range (18.5 to 25). Keep it steady with about ${n.act.minutes} minutes of movement a week and ${n.act.steps.toLocaleString()} steps a day.`;
    return `Your BMI is ${coachBmiText(n.bmi)}. That is above the healthy range (25). Add 10 minutes of walking each day and a gentle 300 to 500 kcal gap. Ask a doctor before a big change. ${coachHabitHint(COACH_HABITS.walk)}`;
  }
  if (/exercise|workout|move|gym|step|walk|run|sport|active/.test(q)) {
    return `Aim for about ${n.act.minutes} minutes of movement a week and ${n.act.steps.toLocaleString()} steps a day. Short walks count too.`;
  }
  if (/sleep|rest|bed|tired|nap/.test(q)) {
    return `Most adults need 7 to 9 hours of sleep. Keep the same sleep and wake times each day. Stop screens 30 minutes before bed. ${coachHabitHint(COACH_HABITS.sleep)}`;
  }
  if (/habit|streak|next|add|todo|to-do/.test(q)) {
    const st = dayStats(todayKey());
    const ps = perfectStreak();
    return `You have ${account.habits.length} ${account.habits.length === 1 ? 'habit' : 'habits'} and ${st.done} of ${st.total} done today.${ps.current > 0 ? ` Your perfect-day streak is ${ps.current} ${ps.current === 1 ? 'day' : 'days'}.` : ''} A good next habit is "${COACH_HABITS.walk.name}". Use the suggestion card below to add it.`;
  }
  if (/plan|suggest|advice|all|help|start|goal/.test(q)) {
    return `Here is your short plan. BMI ${coachBmiText(n.bmi)} (${n.bmiLabel.toLowerCase()}). About ${n.target} kcal and ${n.water} L of water a day. Move about ${n.act.minutes} minutes a week and aim for ${n.act.steps.toLocaleString()} steps a day. Sleep 7 to 9 hours. Start with one small habit today.`;
  }
  return 'I can help with weight, food, water, movement, sleep, and habits. Try one of the quick questions above.';
}

function askCoach(question) {
  if (!account) return;
  const q = String(question || '').trim();
  if (!q) return;
  const smart = typeof smartCoachIntercept === 'function' ? smartCoachIntercept(q) : null;
  const reply = smart ? smart.reply : coachReply(q);
  coachChat.push({ role: 'user', text: q });
  const entry = { role: 'coach', text: reply };
  if (smart && smart.pending) entry.smart = smart.pending;
  if (!smart && /^I can help with/i.test(reply)) entry.search = q;
  coachChat.push(entry);
  if (coachChat.length > 12) coachChat = coachChat.slice(-12);
  renderCoachChat();
  if (typeof speak === 'function') {
    playPop();
    speak(reply);
  }
}

function handleCoachChatSubmit(event) {
  event.preventDefault();
  const input = $('coachChatInput');
  if (!input) return;
  const q = input.value.trim();
  if (!q) return;
  input.value = '';
  askCoach(q);
  input.focus();
}

/* ---------- Floating coach dock (shown on every app tab) ---------- */
function setCoachDock(open) {
  const panel = $('coachDockPanel');
  const btn = $('coachDockBtn');
  if (!panel) return;
  panel.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function toggleCoachDock() {
  const panel = $('coachDockPanel');
  if (!panel) return;
  setCoachDock(panel.hidden);
}

function closeCoachDock() { setCoachDock(false); }

function handleCoachDockSubmit(event) {
  event.preventDefault();
  const input = $('coachDockInput');
  if (!input) return;
  const q = input.value.trim();
  if (!q) return;
  input.value = '';
  askCoach(q);
  input.focus();
}

function handleCoachGoogleSearch(event) {
  event.preventDefault();
  const input = $('coachGoogleInput');
  const q = input ? input.value.trim() : '';
  if (!q) { toast('Type something to search first.', 'target'); return; }
  window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener');
  if (input) input.value = '';
}
