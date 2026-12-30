/* Ritual — small inline mini games shown on each app page */

const MINI_STORE_KEY = 'ritual.minigames.v1';
let miniBest = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(MINI_STORE_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch (err) { return {}; }
})();

function miniSaveBest(key, value) {
  miniBest[key] = value;
  try { localStorage.setItem(MINI_STORE_KEY, JSON.stringify(miniBest)); } catch (err) { /* ignore */ }
}
function miniFmtSec(ms) { return `${(ms / 1000).toFixed(2)}s`; }

function miniShell(root, opts) {
  root.innerHTML = `
    <div class="mini-head">
      <div>
        <p class="eyebrow">${opts.eyebrow}</p>
        <h3>${opts.title}</h3>
        <p class="mini-sub">${opts.sub}</p>
      </div>
      <div class="mini-best"><span>${opts.bestLabel || 'Best'}</span><strong>—</strong></div>
    </div>
    <div class="mini-stage"></div>
    <div class="mini-foot">
      <span class="mini-status" role="status">Press start to play.</span>
      <button class="btn btn-primary btn-small mini-start" type="button">Start</button>
    </div>`;
  return {
    stage: root.querySelector('.mini-stage'),
    status: root.querySelector('.mini-status'),
    startBtn: root.querySelector('.mini-start'),
    bestEl: root.querySelector('.mini-best strong')
  };
}

/* ---------- Today: Tap the glow (8 seconds) ---------- */
function mountMiniTap(root) {
  const ui = miniShell(root, {
    eyebrow: 'QUICK BREAK',
    title: 'Tap the glow',
    sub: 'Tap the glowing tile as often as you can in 8 seconds.',
    bestLabel: 'Best taps'
  });
  let score = 0;
  let lit = -1;
  let running = false;
  let endTimer = null;
  let tick = null;
  let endAt = 0;
  ui.stage.innerHTML = `<div class="mini-grid">${Array.from({ length: 6 }, (_, i) => `<button type="button" class="mini-tile" data-tile="${i}" aria-label="Tile ${i + 1}"></button>`).join('')}</div>`;
  const tiles = [...ui.stage.querySelectorAll('.mini-tile')];
  const showBest = () => { ui.bestEl.textContent = miniBest.tap ? String(miniBest.tap) : '—'; };
  const moveLight = () => {
    let next = lit;
    while (next === lit) next = Math.floor(Math.random() * tiles.length);
    lit = next;
    tiles.forEach((t, i) => t.classList.toggle('is-lit', i === lit));
  };
  const finish = () => {
    running = false;
    clearTimeout(endTimer);
    clearInterval(tick);
    tiles.forEach((t) => t.classList.remove('is-lit'));
    ui.startBtn.textContent = 'Play again';
    const best = Number(miniBest.tap) || 0;
    if (score > best) {
      miniSaveBest('tap', score);
      ui.status.textContent = `Score ${score}. New best!`;
    } else {
      ui.status.textContent = `Score ${score}. Best ${best}.`;
    }
    showBest();
  };
  ui.stage.addEventListener('click', (event) => {
    const tile = event.target.closest('.mini-tile');
    if (!tile || !running) return;
    if (Number(tile.dataset.tile) === lit) {
      score += 1;
      ui.status.textContent = `${score} taps · ${Math.max(0, Math.ceil((endAt - Date.now()) / 1000))}s left`;
      moveLight();
    }
  });
  ui.startBtn.addEventListener('click', () => {
    clearTimeout(endTimer);
    clearInterval(tick);
    score = 0;
    running = true;
    lit = -1;
    endAt = Date.now() + 8000;
    ui.startBtn.textContent = 'Restart';
    moveLight();
    ui.status.textContent = '0 taps · 8s left';
    endTimer = setTimeout(finish, 8000);
    tick = setInterval(() => {
      if (running) ui.status.textContent = `${score} taps · ${Math.max(0, Math.ceil((endAt - Date.now()) / 1000))}s left`;
    }, 250);
  });
  showBest();
}

/* ---------- Analysis: Order run (tap 1 to 5 in order) ---------- */
function mountMiniOrder(root) {
  const ui = miniShell(root, {
    eyebrow: 'NUMBER BREAK',
    title: 'Order run',
    sub: 'Tap the numbers from 1 to 5 in order. Go as fast as you can.',
    bestLabel: 'Best time'
  });
  let order = 1;
  let running = false;
  let startedAt = 0;
  const showBest = () => { ui.bestEl.textContent = miniBest.order ? miniFmtSec(miniBest.order) : '—'; };
  const deal = () => {
    const nums = [1, 2, 3, 4, 5].sort(() => Math.random() - 0.5);
    ui.stage.innerHTML = `<div class="mini-order">${nums.map((n) => `<button type="button" class="mini-chip" data-n="${n}">${n}</button>`).join('')}</div>`;
  };
  deal();
  ui.startBtn.addEventListener('click', () => {
    order = 1;
    running = true;
    startedAt = Date.now();
    deal();
    ui.startBtn.textContent = 'Restart';
    ui.status.textContent = 'Tap 1 first.';
  });
  ui.stage.addEventListener('click', (event) => {
    const chip = event.target.closest('.mini-chip');
    if (!chip || !running || chip.disabled) return;
    const n = Number(chip.dataset.n);
    if (n !== order) {
      ui.status.textContent = `Next is ${order}. Try again.`;
      return;
    }
    chip.classList.add('is-done');
    chip.disabled = true;
    order += 1;
    if (order > 5) {
      running = false;
      ui.startBtn.textContent = 'Play again';
      const time = Date.now() - startedAt;
      const best = Number(miniBest.order) || 0;
      if (!best || time < best) {
        miniSaveBest('order', time);
        ui.status.textContent = `${miniFmtSec(time)}. New best!`;
      } else {
        ui.status.textContent = `${miniFmtSec(time)}. Best ${miniFmtSec(best)}.`;
      }
      showBest();
    } else {
      ui.status.textContent = `Tap ${order} next.`;
    }
  });
  showBest();
}

/* ---------- My habits: What vanished? (memory) ---------- */
const MINI_EMOJIS = ['🍀', '⚡', '🌙', '🔥', '💧', '⭐', '🍎', '🧘', '🎯', '🌈', '🍩', '🚀'];

function mountMiniMissing(root) {
  const ui = miniShell(root, {
    eyebrow: 'MEMORY BREAK',
    title: 'What vanished?',
    sub: 'Memorize the four icons. Then pick the one that hides.',
    bestLabel: 'Best round'
  });
  let round = 0;
  let busy = false;
  let pool = [];
  let hidden = '';
  let timer = null;
  const showBest = () => { ui.bestEl.textContent = miniBest.missing ? String(miniBest.missing) : '—'; };
  const startRound = () => {
    clearTimeout(timer);
    busy = true;
    pool = [...MINI_EMOJIS].sort(() => Math.random() - 0.5).slice(0, 4);
    hidden = pool[Math.floor(Math.random() * pool.length)];
    ui.stage.innerHTML = `<div class="mini-memorize"><span class="mini-slot">${pool[0]}</span><span class="mini-slot">${pool[1]}</span><span class="mini-slot">${pool[2]}</span><span class="mini-slot">${pool[3]}</span></div><small class="mini-tip">Memorize...</small>`;
    ui.status.textContent = `Round ${round}. Look at the icons.`;
    timer = setTimeout(() => {
      const shown = pool.map((e) => (e === hidden ? '<span class="mini-slot is-unknown">?</span>' : `<span class="mini-slot">${e}</span>`)).join('');
      const opts = [...pool].sort(() => Math.random() - 0.5);
      ui.stage.innerHTML = `<div class="mini-memorize">${shown}</div><div class="mini-options">${opts.map((e) => `<button type="button" class="mini-option" data-emoji="${e}" aria-label="Icon ${e}">${e}</button>`).join('')}</div>`;
      ui.status.textContent = 'Which icon is hidden?';
    }, 1700);
  };
  ui.startBtn.addEventListener('click', () => {
    round = 1;
    ui.startBtn.textContent = 'Restart';
    startRound();
  });
  ui.stage.addEventListener('click', (event) => {
    const opt = event.target.closest('.mini-option');
    if (!opt || !busy) return;
    const picked = opt.dataset.emoji;
    if (picked !== hidden) {
      ui.status.textContent = `Not ${picked}. Look again.`;
      return;
    }
    busy = false;
    const cleared = round;
    round += 1;
    const best = Number(miniBest.missing) || 0;
    if (cleared > best) {
      miniSaveBest('missing', cleared);
      ui.status.textContent = `Yes! ${cleared} in a row. New best! Next round...`;
      showBest();
    } else {
      ui.status.textContent = `Yes! ${cleared} in a row. Next round...`;
    }
    timer = setTimeout(startRound, 800);
  });
  ui.stage.innerHTML = '<div class="mini-memorize"><span class="mini-slot">🍀</span><span class="mini-slot">⚡</span><span class="mini-slot">🌙</span><span class="mini-slot">🔥</span></div><small class="mini-tip">Press start to play</small>';
  showBest();
}

/* ---------- Coach: Reaction test ---------- */
function mountMiniReaction(root) {
  const ui = miniShell(root, {
    eyebrow: 'LIGHTNING ROUND',
    title: 'Reaction test',
    sub: 'Wait for green, then tap the pad as fast as you can.',
    bestLabel: 'Best time'
  });
  let state = 'idle';
  let timer = null;
  let goAt = 0;
  const showBest = () => { ui.bestEl.textContent = miniBest.reaction ? `${miniBest.reaction} ms` : '—'; };
  const paint = () => {
    const label = { idle: 'Press start', waiting: 'Wait for green...', go: 'TAP NOW!', done: 'Nice!' }[state] || 'Press start';
    ui.stage.innerHTML = `<button type="button" class="mini-pad is-${state}">${label}</button>`;
  };
  ui.startBtn.addEventListener('click', () => {
    clearTimeout(timer);
    state = 'waiting';
    paint();
    ui.startBtn.textContent = 'Restart';
    ui.status.textContent = 'Wait for green...';
    timer = setTimeout(() => {
      state = 'go';
      goAt = Date.now();
      paint();
      ui.status.textContent = 'Tap the pad now!';
    }, 1200 + Math.random() * 1600);
  });
  ui.stage.addEventListener('click', (event) => {
    const pad = event.target.closest('.mini-pad');
    if (!pad) return;
    if (state === 'waiting') {
      clearTimeout(timer);
      state = 'idle';
      paint();
      ui.startBtn.textContent = 'Try again';
      ui.status.textContent = 'Too soon! Press start and wait for green.';
      return;
    }
    if (state !== 'go') return;
    const ms = Date.now() - goAt;
    state = 'done';
    paint();
    ui.startBtn.textContent = 'Play again';
    const best = Number(miniBest.reaction) || 0;
    if (!best || ms < best) {
      miniSaveBest('reaction', ms);
      ui.status.textContent = `${ms} ms. New best!`;
    } else {
      ui.status.textContent = `${ms} ms. Best ${best} ms.`;
    }
    showBest();
  });
  paint();
  showBest();
}

function initMiniGames() {
  const mounts = { tap: mountMiniTap, order: mountMiniOrder, missing: mountMiniMissing, reaction: mountMiniReaction };
  $$('.mini-game[data-mini]').forEach((root) => {
    const fn = mounts[root.dataset.mini];
    if (!fn || root.dataset.ready) return;
    root.dataset.ready = '1';
    fn(root);
  });
}
