/* Ritual — home page: auto-changing highlight showcase (information only, no links). */

const HOME_SLIDES_MS = 2600;
const HOME_SLIDES_SLOW_MS = 9000;

const HOME_HIGHLIGHTS = [
  {
    icon: '☀️', title: 'Today', tag: 'PAGE 1', tone: '#164af2', soft: '#eaf0ff',
    chips: ['One tap check-in', '+10 points', 'Streak bonus'],
    text: 'One tap checks off a habit. Each check-in gives 10 points, and every streak day adds 5 more.',
    visual: `<div class="hs-visual hs-check"><span class="hs-tile"><i>💧</i><b>✓</b></span><span class="hs-tile"><i>📖</i><b>✓</b></span><span class="hs-tile"><i>🏃</i><b>✓</b></span><span class="hs-tile"><i>🧘</i><b>✓</b></span></div>`
  },
  {
    icon: '📊', title: 'Analysis', tag: 'PAGE 2', tone: '#0d7d72', soft: '#e2f6f2',
    chips: ['Week & month', '3D bars', 'Heatmap'],
    text: 'See your week or month in 3D bars, a line, or a heatmap. Step back to any older week.',
    visual: `<div class="hs-visual hs-bars"><i></i><i></i><i></i><i></i><i></i></div>`
  },
  {
    icon: '🎮', title: 'Games', tag: 'PAGE 3', tone: '#b45309', soft: '#fff2dc',
    chips: ['24 arcade games', '4 mini games', '10 unlock at 200+ pts'],
    text: '24 arcade games give points. Play 14 free games, and unlock 10 more when you have more than 200 points. Each game has its own page.',
    visual: `<div class="hs-visual hs-games"><span>⚡</span><span>🃏</span><span>🎨</span><span>➗</span></div>`
  },
  {
    icon: '✅', title: 'My habits', tag: 'PAGE 4', tone: '#15803d', soft: '#e6f7ec',
    chips: ['Custom icons', 'Weekly goal', 'Color tags'],
    text: 'Add, edit, and color your habits. Pick any icon and a weekly goal, and see week dots for each one.',
    visual: `<div class="hs-visual hs-rows"><span><i>💧</i><em>Drink water</em><b>✓</b></span><span><i>📖</i><em>Read 20 min</em><b>✓</b></span><span><i>🏃</i><em>Move 30 min</em><b>✓</b></span></div>`
  },
  {
    icon: '🤖', title: 'Coach', tag: 'PAGE 5', tone: '#6d28d9', soft: '#f2ebff',
    chips: ['Simple plan', 'Google search', 'On every tab'],
    text: 'Add your height, weight, age, and goal. The coach makes a simple plan, can search Google, and stays with you on every tab.',
    visual: `<div class="hs-visual hs-coach"><span class="hs-bot">🤖</span><span class="hs-bubble">Try a 10 minute walk today!</span></div>`
  },
  {
    icon: '💾', title: 'Your data', tag: 'ALWAYS', tone: '#0369a1', soft: '#e6f3ff',
    chips: ['Auto database save', 'Backup file', 'Works offline'],
    text: 'Your account saves in the app\'s own database automatically. Back up to a file, a folder, or Google Drive. The app works offline.',
    visual: `<div class="hs-visual hs-data"><span>📄</span><span>☁️</span><span>🛡️</span></div>`
  }
];

let hsIndex = 0;
let hsTimer = null;
let hsSlow = false;

function hsDelay() { return hsSlow ? HOME_SLIDES_SLOW_MS : HOME_SLIDES_MS; }

/* ---------- Auto-changing highlight showcase ---------- */
function hsAllowed() {
  const home = $('homeScreen');
  if (!home || home.hidden || document.hidden) return false;
  if (account && account.settings && account.settings.showcase === false) return false;
  return true;
}

function hsPaint() {
  const root = $('homeShowcase');
  if (!root) return;
  const current = HOME_HIGHLIGHTS[hsIndex] || HOME_HIGHLIGHTS[0];
  root.style.setProperty('--hs-tone', current.tone);
  root.style.setProperty('--hs-soft', current.soft);
  root.querySelectorAll('.hs-slide').forEach((el, i) => {
    el.classList.toggle('is-active', i === hsIndex);
    el.setAttribute('aria-hidden', i === hsIndex ? 'false' : 'true');
  });
  root.querySelectorAll('.hs-dot').forEach((el, i) => {
    el.classList.toggle('is-active', i === hsIndex);
    el.setAttribute('aria-pressed', i === hsIndex ? 'true' : 'false');
  });
  root.querySelectorAll('.hs-item').forEach((el, i) => {
    el.classList.toggle('is-active', i === hsIndex);
  });
  hsProgressPaint();
}

/* The progress bar follows the current speed, so it fills in the same time as the slide stays. */
function hsProgressPaint() {
  const root = $('homeShowcase');
  if (!root) return;
  root.style.setProperty('--hs-ms', `${hsDelay()}ms`);
  root.classList.toggle('is-reading', hsSlow);
  const bar = root.querySelector('.hs-progress i');
  if (bar) {
    bar.style.animation = 'none';
    void bar.offsetWidth;
    bar.style.animation = '';
  }
}

function hsSetSlow(on) {
  if (hsSlow === on) return;
  hsSlow = on;
  hsProgressPaint();
  hsSchedule();
}

function hsGo(i, manual) {
  const total = HOME_HIGHLIGHTS.length;
  hsIndex = ((i % total) + total) % total;
  hsPaint();
  if (manual) hsSchedule();
}

function hsSchedule() {
  clearInterval(hsTimer);
  hsTimer = setInterval(() => {
    if (!hsAllowed()) return;
    hsIndex = (hsIndex + 1) % HOME_HIGHLIGHTS.length;
    hsPaint();
  }, hsDelay());
}

function restartHomeShowcase() {
  hsIndex = 0;
  hsPaint();
  hsSchedule();
}

function initHomeShowcase() {
  const root = $('homeShowcase');
  if (!root) return;
  const slides = HOME_HIGHLIGHTS.map((h, i) => `
    <article class="hs-slide${i === 0 ? ' is-active' : ''}" data-hs-slide="${i}" aria-hidden="${i === 0 ? 'false' : 'true'}" style="--tone:${h.tone};--soft:${h.soft}">
      <span class="hs-tag">${h.tag}</span>
      ${h.visual}
      <h3><span class="hs-icon" aria-hidden="true">${h.icon}</span> ${h.title}</h3>
      <p class="hs-text">${h.text}</p>
      <div class="hs-chips">${h.chips.map((c) => `<span>${c}</span>`).join('')}</div>
    </article>`).join('');
  const dots = HOME_HIGHLIGHTS.map((h, i) => `<button class="hs-dot${i === 0 ? ' is-active' : ''}" type="button" data-hs-dot="${i}" aria-label="Show highlight ${i + 1}: ${h.title}" aria-pressed="${i === 0 ? 'true' : 'false'}"></button>`).join('');
  const items = HOME_HIGHLIGHTS.map((h, i) => `
    <div class="hs-item${i === 0 ? ' is-active' : ''}" data-hs-item="${i}" style="--tone:${h.tone};--soft:${h.soft}">
      <span class="hs-item-icon" aria-hidden="true">${h.icon}</span>
      <span class="hs-item-body"><strong>${h.title}</strong><span>${h.text}</span></span>
      <span class="hs-item-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
    </div>`).join('');
  root.innerHTML = `
    <div class="hs-stage">
      <span class="hs-deco hs-deco-a" aria-hidden="true"></span>
      <span class="hs-deco hs-deco-b" aria-hidden="true"></span>
      <div class="hs-slides" aria-live="off">${slides}</div>
      <div class="hs-controls">
        <button class="icon-btn hs-arrow" type="button" data-hs-act="prev" aria-label="Previous highlight"><svg class="icon"><use href="#i-left"></use></svg></button>
        <div class="hs-dots" role="group" aria-label="Highlights">${dots}</div>
        <button class="icon-btn hs-arrow" type="button" data-hs-act="next" aria-label="Next highlight"><svg class="icon"><use href="#i-right"></use></svg></button>
      </div>
      <div class="hs-progress" aria-hidden="true"><i></i></div>
    </div>
    <div class="hs-side">
      <p class="eyebrow">WHOLE APP HIGHLIGHTS</p>
      <h2>Everything Ritual can do</h2>
      <p class="hs-lead">The card changes every few seconds. Rest the cursor on it to slow it down for reading. Use the arrows or dots to look around.</p>
      <div class="hs-list">${items}</div>
    </div>`;
  root.addEventListener('click', (event) => {
    const dot = event.target.closest('[data-hs-dot]');
    const act = dot ? null : event.target.closest('[data-hs-act]');
    if (dot) hsGo(Number(dot.dataset.hsDot), true);
    else if (act) hsGo(hsIndex + (act.dataset.hsAct === 'next' ? 1 : -1), true);
    // A mouse or finger click should not leave focus behind, so the card goes back to normal speed on leave.
    if ((dot || act) && event.detail > 0 && document.activeElement && document.activeElement.blur) {
      document.activeElement.blur();
    }
  });
  // Slow the card down while the cursor rests on it, so there is time to read.
  root.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'touch') return;
    hsSetSlow(true);
  });
  root.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return;
    hsSetSlow(false);
  });
  // Keyboard users get the same slower speed while focus is inside the card.
  root.addEventListener('focusin', () => hsSetSlow(true));
  root.addEventListener('focusout', (event) => {
    if (!root.contains(event.relatedTarget)) hsSetSlow(false);
  });
  hsPaint();
  hsSchedule();
}
