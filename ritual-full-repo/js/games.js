/* Ritual — 24 short games, points bar, and rewards. Each game has its own page. */

const TAP_GAME_MS = 10000;
const MEMORY_GAME_MS = 45000;
const MEMORY_ICONS = ['🍀', '⚡', '🌙', '🔥', '💧', '⭐'];
const GAME_LOCK_POINTS = 200;
let gameRun = null;
let currentGame = null;

/* ---------- Game catalog ---------- */
const GAME_CATALOG = [
  { id: 'tap', name: 'Quick Tap', icon: '⚡', tag: '10 seconds', desc: 'Tap the glowing tile as many times as you can before time runs out. +3 points per tap.', start: 'tap', restricted: false },
  { id: 'memory', name: 'Memory Match', icon: '🃏', tag: '45 seconds', desc: 'Flip the cards and find all 6 pairs. +6 points per pair, and +15 points for a full board.', start: 'memory', restricted: false },
  { id: 'odd', name: 'Odd One Out', icon: '🎨', tag: '30 seconds', desc: 'One tile has a slightly different color. Find it fast. +5 points per correct pick.', start: 'odd', restricted: false },
  { id: 'math', name: 'Math Sprint', icon: '➗', tag: '40 seconds', desc: 'Solve quick sums and pick the right answer. +4 points per right answer.', start: 'math', restricted: false },
  { id: 'reaction', name: 'Reaction Rush', icon: '🟢', tag: '5 rounds', desc: 'Wait for the pad to turn green, then tap it fast. +4 points per fast tap.', start: 'reaction', restricted: false },
  { id: 'colorword', name: 'Color Words', icon: '🌈', tag: '30 seconds', desc: 'A word is shown in a different color. Tap the color of the ink, not the word. +4 points per right answer.', start: 'choice', mode: 'colorword', restricted: false },
  { id: 'numberorder', name: 'Number Order', icon: '🔢', tag: '30 seconds', desc: 'Tap the numbers from 1 to 9 in the right order. +3 points per number.', start: 'order', kind: 'number', restricted: false },
  { id: 'evenodd', name: 'Even or Odd', icon: '⚖️', tag: '30 seconds', desc: 'Look at the number and pick even or odd. +4 points per right answer.', start: 'choice', mode: 'evenodd', restricted: false },
  { id: 'higherlower', name: 'Higher or Lower', icon: '📈', tag: '30 seconds', desc: 'Two numbers appear. Tap the bigger number. +4 points per right answer.', start: 'compare', restricted: false },
  { id: 'letterorder', name: 'Letter Order', icon: '🔤', tag: '30 seconds', desc: 'Tap the letters from A to I in the right order. +3 points per letter.', start: 'order', kind: 'letter', restricted: false },
  { id: 'starcount', name: 'Star Counter', icon: '⭐', tag: '30 seconds', desc: 'Count the stars and pick the right number. +4 points per right answer.', start: 'count', target: '⭐', decoy: '🌙', restricted: false },
  { id: 'missingnumber', name: 'Missing Number', icon: '🧩', tag: '30 seconds', desc: 'Find the number that completes the pattern. +4 points per right answer.', start: 'choice', mode: 'missingnumber', restricted: false },
  { id: 'fastcompare', name: 'Fast Compare', icon: '⚡', tag: '20 seconds', desc: 'Tap the bigger number before the clock runs out. +6 points per right answer.', start: 'compare', fast: true, restricted: false },
  { id: 'patternnext', name: 'Pattern Next', icon: '🧠', tag: '30 seconds', desc: 'See the pattern and pick what comes next. +4 points per right answer.', start: 'choice', mode: 'patternnext', restricted: false },

  { id: 'timestable', name: 'Times Table', icon: '✖️', tag: '🔒 200+ points', desc: 'Solve times table questions and pick the right answer. +5 points per right answer.', start: 'choice', mode: 'timestable', restricted: true },
  { id: 'spelling', name: 'Spelling Bee', icon: '🐝', tag: '🔒 200+ points', desc: 'Pick the word that is spelled right. +5 points per right answer.', start: 'choice', mode: 'spelling', restricted: true },
  { id: 'colortrap', name: 'Color Trap', icon: '🎭', tag: '🔒 200+ points', desc: 'Fast color words with more choices. Tap the ink color. +6 points per right answer.', start: 'choice', mode: 'colortrap', restricted: true },
  { id: 'science', name: 'Science Quiz', icon: '🔬', tag: '🔒 200+ points', desc: 'Simple science questions with three answers. +5 points per right answer.', start: 'choice', mode: 'science', restricted: true },
  { id: 'mathmix', name: 'Math Mix', icon: '🧮', tag: '🔒 200+ points', desc: 'Mixed sums and take-aways. Pick the right answer. +5 points per right answer.', start: 'choice', mode: 'mathmix', restricted: true },
  { id: 'targethunt', name: 'Target Hunt', icon: '🎯', tag: '🔒 200+ points', desc: 'Find the target symbol in a busy grid. +4 points per find.', start: 'find', target: '🎯', decoy: '🎈', restricted: true },
  { id: 'primepick', name: 'Prime Pick', icon: '🔍', tag: '🔒 200+ points', desc: 'Say if the number is prime. +5 points per right answer.', start: 'choice', mode: 'primepick', restricted: true },
  { id: 'bigsum', name: 'Big Sum', icon: '➕', tag: '🔒 200+ points', desc: 'Add bigger numbers and pick the right answer. +5 points per right answer.', start: 'choice', mode: 'bigsum', restricted: true },
  { id: 'opposites', name: 'Word Opposites', icon: '🔄', tag: '🔒 200+ points', desc: 'Pick the word that means the opposite. +5 points per right answer.', start: 'choice', mode: 'opposites', restricted: true },
  { id: 'ultimatetap', name: 'Ultimate Tap', icon: '🔥', tag: '🔒 200+ points', desc: 'A bigger 4x4 grid and only 8 seconds. +5 points per tap.', start: 'ultimatetap', restricted: true }
];

function gameById(id) { return GAME_CATALOG.find((g) => g.id === id) || null; }

function gameIsLocked(g) {
  if (!g || !g.restricted) return false;
  const pts = account && account.game ? Number(account.game.points) || 0 : 0;
  return pts <= GAME_LOCK_POINTS;
}

function renderGame() {
  if (!account) return;
  const hub = $('gameHub');
  if (!hub) return;
  if (!account.game) account.game = sanitizeGame(null);
  const g = account.game;
  const lv = gameLevel();
  const ps = perfectStreak();
  const points = Number(g.points) || 0;
  const freeGames = GAME_CATALOG.filter((x) => !x.restricted);
  const lockedGames = GAME_CATALOG.filter((x) => x.restricted);
  const card = (game) => {
    const locked = gameIsLocked(game);
    return `<article class="game-card${locked ? ' is-locked' : ''}">
      <span class="game-card-icon" aria-hidden="true">${game.icon}</span>
      <div class="game-card-body">
        <span class="game-card-tag">${locked ? '🔒 More than 200 points' : esc(game.tag)}</span>
        <h3>${esc(game.name)}</h3>
        <p>${esc(game.desc)}</p>
        <button class="btn ${locked ? 'btn-ghost' : 'btn-primary'} btn-small" type="button" data-action="play-game" data-game="${game.id}" aria-disabled="${locked ? 'true' : 'false'}"><svg class="icon"><use href="${locked ? '#i-target' : '#i-play'}"></use></svg>${locked ? 'Locked' : 'Play'}</button>
      </div>
    </article>`;
  };

  hub.innerHTML = `
    <div class="game-panel">
      <div class="game-head">
        <div>
          <p class="eyebrow">PLAY &amp; EARN</p>
          <h2 id="gameTitle">Game zone</h2>
          <p class="panel-sub">Check off habits to earn points. A longer habit streak gives more points for every check-in. Pick any game to open its own page. Ten games unlock when you have more than 200 points.</p>
        </div>
        <div class="points-badge" aria-label="${points} points">
          <span class="points-star" aria-hidden="true">★</span>
          <strong>${points.toLocaleString()}</strong>
          <small>points</small>
        </div>
      </div>

      <div class="points-bar-card">
        <div class="points-bar-top">
          <span class="level-chip">Level ${lv.level}</span>
          <span class="points-next">${lv.toNext} points to level ${lv.level + 1}</span>
        </div>
        <div class="points-track" role="progressbar" aria-valuemin="0" aria-valuemax="${lv.need}" aria-valuenow="${lv.into}" aria-label="Level progress"><i style="width:${lv.pct}%"></i></div>
        <div class="points-meta">
          <span><strong>+${TASK_BASE_POINTS} + ${TASK_STREAK_STEP} × habit streak</strong> per check-in</span>
          <span><strong>${g.gamesPlayed}</strong> ${g.gamesPlayed === 1 ? 'game' : 'games'} played</span>
          <span><strong>${ps.current}</strong> ${ps.current === 1 ? 'day' : 'days'} perfect streak</span>
        </div>
      </div>

      <div class="game-section-head">
        <h3>Free games</h3>
        <span>${freeGames.length} games open to everyone</span>
      </div>
      <div class="game-grid">${freeGames.map(card).join('')}</div>

      <div class="game-section-head is-locked">
        <h3>Points 200+ games</h3>
        <span>${points > GAME_LOCK_POINTS ? 'All unlocked — you have more than 200 points' : `Locked — earn more than ${GAME_LOCK_POINTS} points to open all 10`}</span>
      </div>
      <div class="game-grid">${lockedGames.map(card).join('')}</div>
    </div>`;
}

function gameStage() { return $('gameStage'); }

function stopGameRun() {
  if (gameRun) {
    if (gameRun.timer) clearInterval(gameRun.timer);
    if (gameRun.goTimer) clearTimeout(gameRun.goTimer);
    if (gameRun.timeout) clearTimeout(gameRun.timeout);
  }
  gameRun = null;
}

function showGamePage(g) {
  const page = $('pageGamePlay');
  if (!page) return;
  $$('.app-page').forEach((el) => { el.hidden = el !== page; });
  const title = $('topbarTitle');
  if (title) title.textContent = `🎮 ${g.name}`;
  if (typeof setActiveNav === 'function') setActiveNav('games');
  if (typeof closeSidebar === 'function') closeSidebar();
  try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch (err) { window.scrollTo(0, 0); }
}

function openGame(kind) {
  if (!account) return;
  const g = gameById(kind);
  if (!g) return;
  if (gameIsLocked(g)) {
    toast(`This game needs more than ${GAME_LOCK_POINTS} points. Keep checking off habits to unlock it.`, 'target');
    return;
  }
  stopGameRun();
  currentGame = g.id;
  showGamePage(g);
  if (g.start === 'memory') startMemoryIntro();
  else if (g.start === 'odd') startOddIntro();
  else if (g.start === 'math') startMathIntro();
  else if (g.start === 'reaction') startReactionIntro();
  else if (g.start === 'choice') startChoiceIntro(g.mode);
  else if (g.start === 'order') startOrderIntro(g.kind);
  else if (g.start === 'compare') startCompareIntro(Boolean(g.fast));
  else if (g.start === 'count') startCountIntro(g.target, g.decoy);
  else if (g.start === 'find') startFindIntro(g.target, g.decoy);
  else if (g.start === 'ultimatetap') startUltimateTapIntro();
  else startTapIntro();
}

function closeGame() {
  stopGameRun();
  if (typeof stopSpeech === 'function') stopSpeech();
  currentGame = null;
  if (account && typeof showAppPage === 'function') showAppPage('games');
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function showGameResult({ title, points, detail, again }) {
  const stage = gameStage();
  if (!stage) return;
  if (!account.game) account.game = sanitizeGame(null);
  account.game.gamesPlayed += 1;
  account.game.bestGame = Math.max(account.game.bestGame || 0, points);
  if (points > 0) addGamePoints(points);
  commit('game-played', { delay: 500 });
  renderAll();
  if (typeof playSuccess === 'function') {
    if (points > 0) playSuccess(); else playFail();
    speak(`${title} You earned ${points} points.`);
  }
  const lv = gameLevel();
  stage.innerHTML = `
    <div class="game-result">
      <p class="eyebrow">GAME OVER</p>
      <h2 id="gameModalTitle">${esc(title)}</h2>
      <div class="game-result-points">+${points}<small>points earned</small></div>
      <p class="game-how">${esc(detail)}</p>
      <div class="game-rules game-rules-center">
        <span>Level ${lv.level}</span>
        <span>${account.game.points.toLocaleString()} points total</span>
      </div>
      <div class="game-result-actions">
        <button class="btn btn-ghost" type="button" data-game-act="close">Back to games</button>
        <button class="btn btn-primary" type="button" data-game-act="again">Play again</button>
      </div>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="close"]')) closeGame();
    else if (event.target.closest('[data-game-act="again"]')) {
      stopGameRun();
      again();
    }
  };
}

function introRules(rules) {
  return rules.map((r) => `<span>${esc(r)}</span>`).join('');
}

/* ---------- Quick Tap + Ultimate Tap ---------- */
function startTapIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">MINI GAME</p>
      <h2 id="gameModalTitle">Quick Tap</h2>
      <p class="game-how">Tap the glowing tile as many times as you can before the timer runs out.</p>
      <div class="game-rules">${introRules(['⏱ 10 seconds', '🎯 +3 points per tap'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runTapMode('Quick Tap', TAP_GAME_MS, 3, 3, startTapIntro);
  };
}

function startUltimateTapIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">LOCKED GAME</p>
      <h2 id="gameModalTitle">Ultimate Tap</h2>
      <p class="game-how">A 4x4 grid, only 8 seconds, and faster points. Tap the glowing tile as fast as you can.</p>
      <div class="game-rules">${introRules(['⏱ 8 seconds', '🎯 +5 points per tap', '🔒 More than 200 points'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runTapMode('Ultimate Tap', 8000, 5, 4, startUltimateTapIntro);
  };
}

function runTapMode(title, totalMs, pointsPerTap, columns, again) {
  const stage = gameStage();
  let hits = 0;
  let active = -1;
  let msLeft = totalMs;
  const tilesCount = columns * columns;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">${esc(title)}</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">${(totalMs / 1000).toFixed(1)}s</span>
        <span class="game-hud-chip is-alt" data-hud="hits">0 taps</span>
      </div>
    </div>
    <div class="tap-grid" style="grid-template-columns:repeat(${columns},1fr)">
      ${Array.from({ length: tilesCount }, (_, i) => `<button class="tap-tile" type="button" data-tile="${i}" aria-label="Tile ${i + 1}"></button>`).join('')}
    </div>`;

  const tiles = Array.from(stage.querySelectorAll('.tap-tile'));
  const timeEl = stage.querySelector('[data-hud="time"]');
  const hitsEl = stage.querySelector('[data-hud="hits"]');

  const light = () => {
    let next = Math.floor(Math.random() * tiles.length);
    while (next === active && tiles.length > 1) next = Math.floor(Math.random() * tiles.length);
    active = next;
    tiles[next].classList.add('is-on');
  };

  const endTap = () => {
    if (!gameRun) return;
    stopGameRun();
    const points = hits * pointsPerTap;
    showGameResult({
      title: hits >= 10 ? 'Blazing fast!' : 'Time is up!',
      points,
      detail: `${hits} ${hits === 1 ? 'tap' : 'taps'} in ${Math.round(totalMs / 1000)} seconds.`,
      again
    });
  };

  light();
  if (typeof speak === 'function') speak('Tap the glowing tile. Go!');
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, msLeft / 1000).toFixed(1)}s`;
      if (msLeft <= 0) endTap();
    }, 100)
  };

  tiles.forEach((tile) => {
    tile.addEventListener('click', () => {
      if (!gameRun || !tile.classList.contains('is-on')) return;
      tile.classList.remove('is-on');
      tile.classList.add('is-hit');
      setTimeout(() => tile.classList.remove('is-hit'), 240);
      hits += 1;
      hitsEl.textContent = `${hits} ${hits === 1 ? 'tap' : 'taps'}`;
      light();
    });
  });
}

/* ---------- Memory Match ---------- */
function startMemoryIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">MINI GAME</p>
      <h2 id="gameModalTitle">Memory Match</h2>
      <p class="game-how">Flip two cards. Find all 6 pairs before the timer runs out.</p>
      <div class="game-rules">${introRules(['⏱ 45 seconds', '🃏 6 pairs', '🎯 +6 per pair, +15 for a full board'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runMemory();
  };
}

function runMemory() {
  const stage = gameStage();
  const deck = shuffle(MEMORY_ICONS.concat(MEMORY_ICONS));
  let first = null;
  let lock = false;
  let matches = 0;
  let moves = 0;
  let msLeft = MEMORY_GAME_MS;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Memory Match</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">45s</span>
        <span class="game-hud-chip is-alt" data-hud="pairs">0/6 pairs</span>
      </div>
    </div>
    <div class="memory-grid">
      ${deck.map((icon, i) => `<button class="memory-card" type="button" data-card="${i}" data-icon="${icon}" aria-label="Hidden card"><span class="back">?</span></button>`).join('')}
    </div>`;

  const grid = stage.querySelector('.memory-grid');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const pairsEl = stage.querySelector('[data-hud="pairs"]');

  const endMemory = () => {
    if (!gameRun) return;
    stopGameRun();
    const cleared = matches === MEMORY_ICONS.length;
    const points = matches * 6 + (cleared ? 15 : 0);
    showGameResult({
      title: cleared ? 'Board cleared!' : 'Time is up!',
      points,
      detail: `${matches} of ${MEMORY_ICONS.length} pairs matched in ${plural(moves, 'move')}.`,
      again: startMemoryIntro
    });
  };

  if (typeof speak === 'function') speak('Find all six pairs. Go!');
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) endMemory();
    }, 100)
  };

  grid.addEventListener('click', (event) => {
    const card = event.target.closest('[data-card]');
    if (!card || lock || card.classList.contains('is-up') || card.classList.contains('is-matched')) return;
    card.classList.add('is-up');
    card.textContent = card.dataset.icon;
    if (!first) { first = card; return; }
    moves += 1;
    if (first.dataset.icon === card.dataset.icon) {
      first.classList.remove('is-up');
      card.classList.remove('is-up');
      first.classList.add('is-matched');
      card.classList.add('is-matched');
      first = null;
      matches += 1;
      pairsEl.textContent = `${matches}/${MEMORY_ICONS.length} pairs`;
      if (matches === MEMORY_ICONS.length) endMemory();
    } else {
      lock = true;
      const a = first;
      first = null;
      setTimeout(() => {
        if (!card.isConnected) return;
        a.classList.remove('is-up');
        a.textContent = '?';
        card.classList.remove('is-up');
        card.textContent = '?';
        lock = false;
      }, 650);
    }
  });
}

/* ---------- Odd One Out ---------- */
const ODD_GAME_MS = 30000;

function startOddIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">MINI GAME</p>
      <h2 id="gameModalTitle">Odd One Out</h2>
      <p class="game-how">One tile has a slightly different color. Tap it before the timer runs out. Each round shows new colors.</p>
      <div class="game-rules">${introRules(['⏱ 30 seconds', '🎨 +5 points per correct pick'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runOdd();
  };
}

function runOdd() {
  const stage = gameStage();
  let picks = 0;
  let msLeft = ODD_GAME_MS;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Odd One Out</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">30s</span>
        <span class="game-hud-chip is-alt" data-hud="picks">0 picks</span>
      </div>
    </div>
    <div class="odd-grid"></div>`;

  const grid = stage.querySelector('.odd-grid');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const picksEl = stage.querySelector('[data-hud="picks"]');

  const paint = () => {
    const hue = Math.floor(Math.random() * 360);
    const oddIndex = Math.floor(Math.random() * 9);
    const base = `hsl(${hue} 68% 52%)`;
    const odd = `hsl(${hue} 68% 63%)`;
    grid.innerHTML = Array.from({ length: 9 }, (_, i) => `<button class="odd-tile" type="button" data-tile="${i}" aria-label="Color tile ${i + 1}" style="background:${i === oddIndex ? odd : base}"></button>`).join('');
    grid.dataset.odd = String(oddIndex);
  };

  const endOdd = () => {
    if (!gameRun) return;
    stopGameRun();
    const points = picks * 5;
    showGameResult({
      title: picks >= 6 ? 'Sharp eyes!' : 'Time is up!',
      points,
      detail: `${picks} correct ${picks === 1 ? 'pick' : 'picks'} in 30 seconds.`,
      again: startOddIntro
    });
  };

  paint();
  if (typeof speak === 'function') speak('Find the odd color. Go!');
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) endOdd();
    }, 100)
  };

  grid.addEventListener('click', (event) => {
    const tile = event.target.closest('.odd-tile');
    if (!tile || !gameRun || tile.classList.contains('is-wrong')) return;
    if (Number(tile.dataset.tile) === Number(grid.dataset.odd)) {
      picks += 1;
      picksEl.textContent = `${picks} ${picks === 1 ? 'pick' : 'picks'}`;
      paint();
    } else {
      tile.classList.add('is-wrong');
      setTimeout(() => tile.classList.remove('is-wrong'), 320);
    }
  });
}

/* ---------- Math Sprint ---------- */
const MATH_GAME_MS = 40000;

function startMathIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">MINI GAME</p>
      <h2 id="gameModalTitle">Math Sprint</h2>
      <p class="game-how">Read the sum, then tap the right answer. Each right answer gives a new sum.</p>
      <div class="game-rules">${introRules(['⏱ 40 seconds', '➗ +4 points per right answer'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runMath();
  };
}

function runMath() {
  const stage = gameStage();
  let solved = 0;
  let answer = 0;
  let msLeft = MATH_GAME_MS;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Math Sprint</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">40s</span>
        <span class="game-hud-chip is-alt" data-hud="solved">0 right</span>
      </div>
    </div>
    <div class="math-question" data-math-q></div>
    <div class="math-options" data-math-opts></div>`;

  const qEl = stage.querySelector('[data-math-q]');
  const optsEl = stage.querySelector('[data-math-opts]');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const solvedEl = stage.querySelector('[data-hud="solved"]');

  const next = () => {
    const a = 2 + Math.floor(Math.random() * 11);
    const b = 2 + Math.floor(Math.random() * 11);
    const plus = Math.random() < 0.5;
    const big = Math.max(a, b);
    const small = Math.min(a, b);
    answer = plus ? a + b : big - small;
    qEl.textContent = plus ? `${a} + ${b}` : `${big} − ${small}`;
    const choices = new Set([answer]);
    while (choices.size < 3) {
      const delta = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 6));
      const cand = answer + delta;
      if (cand > 0 && cand !== answer) choices.add(cand);
    }
    optsEl.innerHTML = shuffle([...choices]).map((n) => `<button class="math-option" type="button" data-n="${n}">${n}</button>`).join('');
  };

  const endMath = () => {
    if (!gameRun) return;
    stopGameRun();
    const points = solved * 4;
    showGameResult({
      title: solved >= 10 ? 'Number cruncher!' : 'Time is up!',
      points,
      detail: `${solved} right ${solved === 1 ? 'answer' : 'answers'} in 40 seconds.`,
      again: startMathIntro
    });
  };

  next();
  if (typeof speak === 'function') speak('Solve the sum. Go!');
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) endMath();
    }, 100)
  };

  optsEl.addEventListener('click', (event) => {
    const btn = event.target.closest('.math-option');
    if (!btn || !gameRun || btn.disabled) return;
    if (Number(btn.dataset.n) === answer) {
      solved += 1;
      solvedEl.textContent = `${solved} right`;
      btn.classList.add('is-right');
      next();
    } else {
      btn.disabled = true;
      btn.classList.add('is-wrong');
    }
  });
}

/* ============================================================
   EXTRA GAMES — choice, order, compare, count, find, reaction
   ============================================================ */

function ri(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

function pickChoices(answer, pool, total) {
  const set = new Set([String(answer)]);
  const list = shuffle(pool.map(String).filter((x) => x !== String(answer)));
  for (const x of list) {
    if (set.size >= total) break;
    set.add(x);
  }
  let guard = 0;
  while (set.size < total && guard < 100) {
    guard += 1;
    const cand = String(Number(answer) + ri(-9, 9) * (Math.random() < 0.5 ? 1 : -1));
    if (cand !== String(answer) && Number(cand) > 0) set.add(cand);
  }
  return shuffle([...set]);
}

/* ---------- Choice games ---------- */
const COLOR_WORDS = [
  { name: 'Red', hex: '#e5484d' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Green', hex: '#22a06b' },
  { name: 'Yellow', hex: '#f0b429' },
  { name: 'Purple', hex: '#8b5cf6' },
  { name: 'Orange', hex: '#f97316' }
];

const CHOICE_CONFIGS = {
  colorword: {
    title: 'Color Words', secs: 30, pts: 4,
    how: 'Tap the COLOR of the ink, not the word.',
    rules: ['⏱ 30 seconds', '🎯 +4 points per right answer'],
    make() {
      const ink = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      let word = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      while (word.name === ink.name) word = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      const options = shuffle(COLOR_WORDS.map((x) => x.name)).slice(0, 4);
      if (!options.includes(ink.name)) options[0] = ink.name;
      return { html: `<span style="color:${ink.hex}">${word.name}</span>`, options, answer: ink.name };
    }
  },
  colortrap: {
    title: 'Color Trap', secs: 20, pts: 6,
    how: 'Fast! Tap the ink color, not the word. There are five choices.',
    rules: ['⏱ 20 seconds', '🎯 +6 points per right answer', '🔒 More than 200 points'],
    make() {
      const ink = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      let word = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      while (word.name === ink.name) word = COLOR_WORDS[ri(0, COLOR_WORDS.length - 1)];
      const options = shuffle(COLOR_WORDS.map((x) => x.name)).slice(0, 5);
      if (!options.includes(ink.name)) options[0] = ink.name;
      return { html: `<span style="color:${ink.hex}">${word.name}</span>`, options, answer: ink.name };
    }
  },
  evenodd: {
    title: 'Even or Odd', secs: 30, pts: 4,
    how: 'Look at the number. Pick Even or Odd.',
    rules: ['⏱ 30 seconds', '🎯 +4 points per right answer'],
    make() {
      const n = ri(2, 99);
      return { question: String(n), options: ['Even', 'Odd'], answer: n % 2 === 0 ? 'Even' : 'Odd' };
    }
  },
  missingnumber: {
    title: 'Missing Number', secs: 30, pts: 4,
    how: 'Find the number that completes the pattern.',
    rules: ['⏱ 30 seconds', '🎯 +4 points per right answer'],
    make() {
      const start = ri(1, 9);
      const step = ri(2, 6);
      const seq = [start, start + step, start + step * 2, start + step * 3];
      const hide = ri(1, 3);
      const answer = seq[hide];
      const shown = seq.map((v, i) => (i === hide ? '?' : String(v))).join(' , ');
      return { question: shown, options: pickChoices(answer, [answer + step, answer - step, answer + 1, answer - 1, answer + 2], 4), answer: String(answer) };
    }
  },
  timestable: {
    title: 'Times Table', secs: 30, pts: 5,
    how: 'Solve the times table and pick the right answer.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const a = ri(2, 12);
      const b = ri(2, 12);
      const answer = a * b;
      return { question: `${a} × ${b}`, options: pickChoices(answer, [a * (b + 1), a * (b - 1), answer + 10, answer - 10, answer + 2], 4), answer: String(answer) };
    }
  },
  spelling: {
    title: 'Spelling Bee', secs: 30, pts: 5,
    how: 'Pick the word that is spelled right.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const triples = [
        ['necessary', 'neccessary', 'necesary'],
        ['separate', 'seperate', 'separete'],
        ['because', 'becuase', 'becasue'],
        ['definitely', 'definately', 'definitly'],
        ['rhythm', 'rythm', 'rhythim'],
        ['receive', 'recieve', 'receve'],
        ['tomorrow', 'tommorow', 'tomorow'],
        ['beautiful', 'beutiful', 'beautifull'],
        ['friend', 'freind', 'frend'],
        ['calendar', 'calender', 'calandar'],
        ['exercise', 'excercise', 'exersise'],
        ['knowledge', 'knowlege', 'knowladge']
      ];
      const t = triples[ri(0, triples.length - 1)];
      return { question: 'Which word is correct?', options: shuffle(t), answer: t[0] };
    }
  },
  science: {
    title: 'Science Quiz', secs: 30, pts: 5,
    how: 'Pick the right science answer.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const qs = [
        ['What planet is closest to the Sun?', 'Mercury', ['Venus', 'Earth', 'Mars']],
        ['What gas do plants take in?', 'Carbon dioxide', ['Oxygen', 'Nitrogen', 'Helium']],
        ['How many bones are in an adult human?', '206', ['186', '216', '236']],
        ['What is the centre of an atom called?', 'Nucleus', ['Electron', 'Shell', 'Proton cloud']],
        ['What force pulls things to Earth?', 'Gravity', ['Magnetism', 'Friction', 'Electricity']],
        ['What is H2O?', 'Water', ['Salt', 'Oxygen', 'Hydrogen']],
        ['Which organ pumps blood?', 'Heart', ['Lungs', 'Liver', 'Kidney']],
        ['What is the speed of light closest to?', '300,000 km/s', ['30,000 km/s', '3,000 km/s', '3,000,000 km/s']]
      ];
      const q = qs[ri(0, qs.length - 1)];
      return { question: q[0], options: shuffle([q[1], ...q[2]]), answer: q[1] };
    }
  },
  mathmix: {
    title: 'Math Mix', secs: 30, pts: 5,
    how: 'Mixed sums and take-aways. Pick the right answer.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const a = ri(10, 40);
      const b = ri(2, 20);
      const plus = Math.random() < 0.5;
      const answer = plus ? a + b : Math.max(a, b) - Math.min(a, b);
      const text = plus ? `${a} + ${b}` : `${Math.max(a, b)} − ${Math.min(a, b)}`;
      return { question: text, options: pickChoices(answer, [answer + 1, answer - 1, answer + 5, answer - 5, answer + 10], 4), answer: String(answer) };
    }
  },
  primepick: {
    title: 'Prime Pick', secs: 30, pts: 5,
    how: 'Is the number prime? A prime has exactly two factors: 1 and itself.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47];
      const n = Math.random() < 0.5 ? primes[ri(0, primes.length - 1)] : ri(4, 60);
      const isPrime = primes.includes(n);
      return { question: String(n), options: ['Prime', 'Not prime'], answer: isPrime ? 'Prime' : 'Not prime' };
    }
  },
  bigsum: {
    title: 'Big Sum', secs: 30, pts: 5,
    how: 'Add the bigger numbers and pick the right answer.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const a = ri(15, 89);
      const b = ri(15, 89);
      const answer = a + b;
      return { question: `${a} + ${b}`, options: pickChoices(answer, [answer + 1, answer - 1, answer + 10, answer - 10, answer + 2], 4), answer: String(answer) };
    }
  },
  opposites: {
    title: 'Word Opposites', secs: 30, pts: 5,
    how: 'Pick the word that means the opposite.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer', '🔒 More than 200 points'],
    make() {
      const pairs = [
        ['hot', 'cold', ['warm', 'fire', 'sunny']],
        ['big', 'small', ['large', 'tall', 'wide']],
        ['fast', 'slow', ['quick', 'rapid', 'speedy']],
        ['happy', 'sad', ['glad', 'joyful', 'cheerful']],
        ['light', 'dark', ['bright', 'sunny', 'pale']],
        ['early', 'late', ['soon', 'first', 'quick']],
        ['open', 'closed', ['wide', 'free', 'clear']],
        ['hard', 'soft', ['tough', 'solid', 'firm']],
        ['above', 'below', ['over', 'high', 'top']],
        ['empty', 'full', ['blank', 'open', 'clear']]
      ];
      const p = pairs[ri(0, pairs.length - 1)];
      return { question: p[0], options: shuffle([p[1], ...p[2]]), answer: p[1] };
    }
  },
  patternnext: {
    title: 'Pattern Next', secs: 30, pts: 5,
    how: 'See the pattern and pick what comes next.',
    rules: ['⏱ 30 seconds', '🎯 +5 points per right answer'],
    make() {
      const sets = [['🔴', '🔵'], ['⭐', '🌙'], ['🍎', '🍌'], ['🔥', '💧'], ['🟩', '🟨']];
      const set = sets[ri(0, sets.length - 1)];
      const offset = ri(0, 1);
      const seq = Array.from({ length: 4 }, (_, i) => set[(i + offset) % 2]);
      const answer = seq[3];
      const all = ['🔴', '🔵', '⭐', '🌙', '🍎', '🍌', '🔥', '💧', '🟩', '🟨'];
      const options = shuffle([answer, ...shuffle(all.filter((x) => x !== answer)).slice(0, 2)]);
      const shown = seq.slice(0, 3).join('  ');
      return { html: `<span style="font-size:38px">${shown}  ?</span>`, options, answer };
    }
  }
};

function startChoiceIntro(mode) {
  const cfg = CHOICE_CONFIGS[mode];
  if (!cfg) return startTapIntro();
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">ARCADE GAME</p>
      <h2 id="gameModalTitle">${esc(cfg.title)}</h2>
      <p class="game-how">${esc(cfg.how)}</p>
      <div class="game-rules">${introRules(cfg.rules)}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runChoice(mode);
  };
}

function runChoice(mode) {
  const cfg = CHOICE_CONFIGS[mode];
  const stage = gameStage();
  let solved = 0;
  let msLeft = cfg.secs * 1000;
  let current = null;
  const again = () => startChoiceIntro(mode);

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">${esc(cfg.title)}</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">${cfg.secs}s</span>
        <span class="game-hud-chip is-alt" data-hud="solved">0 right</span>
      </div>
    </div>
    <div class="math-question" data-q></div>
    <div class="math-options" data-opts></div>`;

  const qEl = stage.querySelector('[data-q]');
  const optsEl = stage.querySelector('[data-opts]');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const solvedEl = stage.querySelector('[data-hud="solved"]');

  const next = () => {
    current = cfg.make();
    qEl.innerHTML = current.html || esc(current.question);
    optsEl.innerHTML = shuffle(current.options).map((op) => `<button class="math-option" type="button" data-ans="${esc(op)}">${esc(op)}</button>`).join('');
  };

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({
      title: solved >= 8 ? 'Great run!' : 'Time is up!',
      points: solved * cfg.pts,
      detail: `${solved} right ${solved === 1 ? 'answer' : 'answers'} in ${cfg.secs} seconds.`,
      again
    });
  };

  next();
  if (typeof speak === 'function') speak(`${cfg.title}. Go!`);
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) end();
    }, 100)
  };

  optsEl.addEventListener('click', (event) => {
    const btn = event.target.closest('.math-option');
    if (!btn || !gameRun || btn.disabled) return;
    if (btn.dataset.ans === String(current.answer)) {
      solved += 1;
      solvedEl.textContent = `${solved} right`;
      btn.classList.add('is-right');
      next();
    } else {
      btn.disabled = true;
      btn.classList.add('is-wrong');
    }
  });
}

/* ---------- Order games ---------- */
function startOrderIntro(kind) {
  const title = kind === 'letter' ? 'Letter Order' : 'Number Order';
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">ARCADE GAME</p>
      <h2 id="gameModalTitle">${title}</h2>
      <p class="game-how">Tap the ${kind === 'letter' ? 'letters' : 'numbers'} in the right order, from start to end.</p>
      <div class="game-rules">${introRules(['⏱ 30 seconds', '🎯 +3 points per right tap'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runOrder(kind);
  };
}

function runOrder(kind) {
  const title = kind === 'letter' ? 'Letter Order' : 'Number Order';
  const stage = gameStage();
  const items = kind === 'letter'
    ? ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']
    : ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  let nextIdx = 0;
  let msLeft = 30000;
  const again = () => startOrderIntro(kind);

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">${title}</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">30s</span>
        <span class="game-hud-chip is-alt" data-hud="solved">0/9</span>
      </div>
    </div>
    <div class="order-grid">
      ${shuffle(items).map((v) => `<button class="order-tile" type="button" data-val="${v}">${v}</button>`).join('')}
    </div>`;

  const grid = stage.querySelector('.order-grid');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const solvedEl = stage.querySelector('[data-hud="solved"]');

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({
      title: nextIdx === 9 ? 'Perfect order!' : 'Time is up!',
      points: nextIdx * 3,
      detail: `${nextIdx} of 9 in the right order.`,
      again
    });
  };

  if (typeof speak === 'function') speak('Tap in order. Go!');
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) end();
    }, 100)
  };

  grid.addEventListener('click', (event) => {
    const tile = event.target.closest('.order-tile');
    if (!tile || !gameRun || tile.disabled) return;
    if (tile.dataset.val === items[nextIdx]) {
      tile.classList.add('is-right');
      tile.disabled = true;
      nextIdx += 1;
      solvedEl.textContent = `${nextIdx}/9`;
      if (nextIdx === 9) end();
    } else {
      tile.classList.add('is-wrong');
      setTimeout(() => tile.classList.remove('is-wrong'), 260);
    }
  });
}

/* ---------- Compare game ---------- */
function startCompareIntro(fast) {
  const title = fast ? 'Fast Compare' : 'Higher or Lower';
  const secs = fast ? 20 : 30;
  const pts = fast ? 6 : 4;
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">ARCADE GAME</p>
      <h2 id="gameModalTitle">${title}</h2>
      <p class="game-how">Two numbers appear. Tap the bigger number.</p>
      <div class="game-rules">${introRules([`⏱ ${secs} seconds`, `🎯 +${pts} points per right answer`])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runCompare(fast);
  };
}

function runCompare(fast) {
  const title = fast ? 'Fast Compare' : 'Higher or Lower';
  const secs = fast ? 20 : 30;
  const pts = fast ? 6 : 4;
  const stage = gameStage();
  let solved = 0;
  let msLeft = secs * 1000;
  let bigger = 'a';
  const again = () => startCompareIntro(fast);

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">${title}</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">${secs}s</span>
        <span class="game-hud-chip is-alt" data-hud="solved">0 right</span>
      </div>
    </div>
    <div class="compare-grid">
      <button class="compare-num" type="button" data-side="a"></button>
      <button class="compare-num" type="button" data-side="b"></button>
    </div>`;

  const aEl = stage.querySelector('[data-side="a"]');
  const bEl = stage.querySelector('[data-side="b"]');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const solvedEl = stage.querySelector('[data-hud="solved"]');

  const next = () => {
    let a = ri(1, 99);
    let b = ri(1, 99);
    while (a === b) b = ri(1, 99);
    bigger = a > b ? 'a' : 'b';
    aEl.textContent = a;
    bEl.textContent = b;
    aEl.disabled = false;
    bEl.disabled = false;
    aEl.classList.remove('is-right', 'is-wrong');
    bEl.classList.remove('is-right', 'is-wrong');
  };

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({ title: solved >= 8 ? 'Quick thinker!' : 'Time is up!', points: solved * pts, detail: `${solved} right ${solved === 1 ? 'answer' : 'answers'} in ${secs} seconds.`, again });
  };

  next();
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) end();
    }, 100)
  };

  [aEl, bEl].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!gameRun || btn.disabled) return;
      if (btn.dataset.side === bigger) {
        solved += 1;
        solvedEl.textContent = `${solved} right`;
        btn.classList.add('is-right');
        setTimeout(() => { if (gameRun) next(); }, 120);
      } else {
        btn.classList.add('is-wrong');
        btn.disabled = true;
      }
    });
  });
}

/* ---------- Count game ---------- */
function startCountIntro(target, decoy) {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">ARCADE GAME</p>
      <h2 id="gameModalTitle">Star Counter</h2>
      <p class="game-how">Count the ${esc(target)} and pick the right number.</p>
      <div class="game-rules">${introRules(['⏱ 30 seconds', '🎯 +4 points per right answer'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runCount(target, decoy);
  };
}

function runCount(target, decoy) {
  const stage = gameStage();
  let solved = 0;
  let msLeft = 30000;
  let count = 0;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Star Counter</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">30s</span>
        <span class="game-hud-chip is-alt" data-hud="solved">0 right</span>
      </div>
    </div>
    <p class="game-how count-ask">How many ${esc(target)}?</p>
    <div class="count-grid" data-grid></div>
    <div class="math-options" data-opts></div>`;

  const gridEl = stage.querySelector('[data-grid]');
  const optsEl = stage.querySelector('[data-opts]');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const solvedEl = stage.querySelector('[data-hud="solved"]');

  const next = () => {
    count = ri(3, 7);
    const cells = Array.from({ length: 12 }, () => decoy);
    for (let i = 0; i < count; i += 1) cells[i] = target;
    gridEl.innerHTML = shuffle(cells).map((c) => `<span class="count-cell">${c}</span>`).join('');
    const options = pickChoices(count, [count + 1, count - 1, count + 2, Math.max(1, count - 2), count + 3], 4);
    optsEl.innerHTML = shuffle(options).map((n) => `<button class="math-option" type="button" data-n="${n}">${n}</button>`).join('');
  };

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({ title: solved >= 8 ? 'Great counting!' : 'Time is up!', points: solved * 4, detail: `${solved} right ${solved === 1 ? 'answer' : 'answers'} in 30 seconds.`, again: () => startCountIntro(target, decoy) });
  };

  next();
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) end();
    }, 100)
  };

  optsEl.addEventListener('click', (event) => {
    const btn = event.target.closest('.math-option');
    if (!btn || !gameRun || btn.disabled) return;
    if (Number(btn.dataset.n) === count) {
      solved += 1;
      solvedEl.textContent = `${solved} right`;
      btn.classList.add('is-right');
      next();
    } else {
      btn.disabled = true;
      btn.classList.add('is-wrong');
    }
  });
}

/* ---------- Find game ---------- */
function startFindIntro(target, decoy) {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">LOCKED GAME</p>
      <h2 id="gameModalTitle">Target Hunt</h2>
      <p class="game-how">Find the ${esc(target)} in the grid. Each find shows a new grid.</p>
      <div class="game-rules">${introRules(['⏱ 30 seconds', '🎯 +4 points per find', '🔒 More than 200 points'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runFind(target, decoy);
  };
}

function runFind(target, decoy) {
  const stage = gameStage();
  let finds = 0;
  let msLeft = 30000;

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Target Hunt</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="time">30s</span>
        <span class="game-hud-chip is-alt" data-hud="finds">0 finds</span>
      </div>
    </div>
    <div class="find-grid" data-grid></div>`;

  const gridEl = stage.querySelector('[data-grid]');
  const timeEl = stage.querySelector('[data-hud="time"]');
  const findsEl = stage.querySelector('[data-hud="finds"]');

  const paint = () => {
    const targetIndex = ri(0, 15);
    gridEl.innerHTML = Array.from({ length: 16 }, (_, i) => `<button class="find-tile" type="button" data-target="${i === targetIndex ? '1' : '0'}">${i === targetIndex ? target : decoy}</button>`).join('');
  };

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({ title: finds >= 10 ? 'Eagle eyes!' : 'Time is up!', points: finds * 4, detail: `${finds} ${finds === 1 ? 'find' : 'finds'} in 30 seconds.`, again: () => startFindIntro(target, decoy) });
  };

  paint();
  gameRun = {
    timer: setInterval(() => {
      msLeft -= 100;
      timeEl.textContent = `${Math.max(0, Math.ceil(msLeft / 1000))}s`;
      if (msLeft <= 0) end();
    }, 100)
  };

  gridEl.addEventListener('click', (event) => {
    const tile = event.target.closest('.find-tile');
    if (!tile || !gameRun) return;
    if (tile.dataset.target === '1') {
      finds += 1;
      findsEl.textContent = `${finds} ${finds === 1 ? 'find' : 'finds'}`;
      paint();
    } else {
      tile.classList.add('is-wrong');
      setTimeout(() => tile.classList.remove('is-wrong'), 260);
    }
  });
}

/* ---------- Reaction game ---------- */
function startReactionIntro() {
  const stage = gameStage();
  stage.innerHTML = `
    <div class="game-intro">
      <p class="eyebrow">ARCADE GAME</p>
      <h2 id="gameModalTitle">Reaction Rush</h2>
      <p class="game-how">Wait for the pad to turn green, then tap it fast. If you tap too early, that round is lost.</p>
      <div class="game-rules">${introRules(['⏱ 5 rounds', '🎯 +4 points per fast tap'])}</div>
      <button class="btn btn-primary btn-lg" type="button" data-game-act="start">Start game</button>
    </div>`;
  stage.onclick = (event) => {
    if (event.target.closest('[data-game-act="start"]')) runReaction();
  };
}

function runReaction() {
  const stage = gameStage();
  let round = 0;
  let hits = 0;
  let state = 'wait';
  let lock = false;
  const again = () => startReactionIntro();

  stage.innerHTML = `
    <div class="game-play-head">
      <h2 id="gameModalTitle">Reaction Rush</h2>
      <div class="game-hud">
        <span class="game-hud-chip" data-hud="round">Round 1/5</span>
        <span class="game-hud-chip is-alt" data-hud="hits">0 hits</span>
      </div>
    </div>
    <div class="reaction-wrap">
      <button class="reaction-pad" type="button" data-pad>Wait...</button>
      <p class="game-how">Tap when the pad turns green.</p>
    </div>`;

  const pad = stage.querySelector('[data-pad]');
  const roundEl = stage.querySelector('[data-hud="round"]');
  const hitsEl = stage.querySelector('[data-hud="hits"]');

  const end = () => {
    if (!gameRun) return;
    stopGameRun();
    showGameResult({ title: hits >= 4 ? 'Lightning fast!' : 'Good try!', points: hits * 4, detail: `${hits} of 5 fast taps.`, again });
  };

  const nextRound = () => {
    if (!gameRun) return;
    round += 1;
    if (round > 5) { end(); return; }
    lock = true;
    state = 'wait';
    roundEl.textContent = `Round ${round}/5`;
    pad.classList.remove('is-go', 'is-wrong');
    pad.textContent = 'Wait...';
    gameRun.goTimer = setTimeout(() => {
      if (!gameRun) return;
      state = 'go';
      lock = false;
      pad.classList.add('is-go');
      pad.textContent = 'TAP!';
    }, 600 + Math.random() * 1400);
  };

  gameRun = { timer: null, goTimer: null };
  nextRound();

  pad.addEventListener('click', () => {
    if (!gameRun || lock) return;
    if (state === 'go') {
      hits += 1;
      hitsEl.textContent = `${hits} ${hits === 1 ? 'hit' : 'hits'}`;
      lock = true;
      pad.classList.remove('is-go');
      pad.classList.add('is-right');
      pad.textContent = 'Nice!';
      gameRun.timeout = setTimeout(nextRound, 350);
    } else if (state === 'wait') {
      lock = true;
      clearTimeout(gameRun.goTimer);
      pad.classList.add('is-wrong');
      pad.textContent = 'Too soon!';
      gameRun.timeout = setTimeout(nextRound, 550);
    }
  });
}
