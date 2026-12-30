/* Ritual — 3D clock and motion physics: springs, card tilt, press bounce, floating field. */

const Phys = (() => {
  const bodies = new Set();
  let raf = 0;
  let last = 0;

  function frame(now) {
    raf = 0;
    const dt = last ? Math.min(0.05, Math.max(0.001, (now - last) / 1000)) : 0.016;
    last = now;
    let alive = false;
    bodies.forEach((body) => {
      const keep = body.update(dt);
      if (keep) alive = true;
      else bodies.delete(body);
    });
    if (alive && bodies.size) { raf = requestAnimationFrame(frame); }
    else { last = 0; }
  }

  function wake() {
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  function add(body) {
    if (!body) return null;
    bodies.add(body);
    wake();
    return body;
  }

  function step(p, target, k, c, dt) {
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 240);
      left -= h;
      p.v += (-k * (p.x - target) - c * p.v) * h;
      p.x += p.v * h;
    }
  }

  function reduced() {
    if (document.documentElement.dataset.motion === 'reduced') return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function visible(el) {
    return !!(el && el.isConnected && el.getClientRects().length);
  }

  return { add, wake, step, reduced, visible };
})();

/* ============================================================
   3D CLOCK — real time on every page
   ============================================================ */
const clockNodes = [];
let clockTimer = null;
let clockTiltBound = false;

function clockMarkup() {
  return '<span class="clock3d-tilt"><span class="clock3d-stage">'
    + '<i class="clock3d-disc clock3d-back"></i>'
    + '<i class="clock3d-disc clock3d-mid"></i>'
    + '<span class="clock3d-face">'
    + '<i class="clock3d-tick tk12"></i><i class="clock3d-tick tk3"></i>'
    + '<i class="clock3d-tick tk6"></i><i class="clock3d-tick tk9"></i>'
    + '<i class="clock3d-hand h-hour"></i>'
    + '<i class="clock3d-hand h-minute"></i>'
    + '<i class="clock3d-hand h-second"></i>'
    + '<i class="clock3d-pin"></i>'
    + '</span></span></span>'
    + '<span class="clock3d-digital" data-clock-time>--:--</span>';
}

function paintClock(node, now) {
  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds() + now.getMilliseconds() / 1000;
  const hourDeg = ((h % 12) + m / 60 + s / 3600) * 30;
  const minDeg = (m + s / 60) * 6;
  const secDeg = s * 6;
  if (node.hour) node.hour.style.transform = `rotate(${hourDeg.toFixed(2)}deg)`;
  if (node.minute) node.minute.style.transform = `rotate(${minDeg.toFixed(2)}deg)`;
  if (node.second) node.second.style.transform = `rotate(${secDeg.toFixed(2)}deg)`;
  const label = `${pad2(h)}:${pad2(m)}`;
  if (node.digital && node.digital.textContent !== label) node.digital.textContent = label;
  const aria = `Local time ${label}`;
  if (node.root.getAttribute('aria-label') !== aria) node.root.setAttribute('aria-label', aria);
}

function updateClocks() {
  const now = new Date();
  clockNodes.forEach((node) => paintClock(node, now));
}

function mountClocks() {
  $$('[data-clock3d]').forEach((root) => {
    if (root.dataset.clockReady === '1') return;
    root.dataset.clockReady = '1';
    root.innerHTML = clockMarkup();
    clockNodes.push({
      root,
      hour: root.querySelector('.h-hour'),
      minute: root.querySelector('.h-minute'),
      second: root.querySelector('.h-second'),
      digital: root.querySelector('.clock3d-digital'),
      tilt: root.querySelector('.clock3d-tilt')
    });
  });
  if (clockNodes.length && !clockTimer) {
    updateClocks();
    clockTimer = setInterval(updateClocks, 100);
  }
}

function initClock3d() {
  mountClocks();
  if (clockTiltBound) return;
  clockTiltBound = true;
  if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;

  const rx = { x: 14, v: 0 };
  const ry = { x: -20, v: 0 };
  let tRx = 14;
  let tRy = -20;
  const body = {
    update(dt) {
      const busy = !Phys.reduced();
      if (!busy) { tRx = 14; tRy = -20; }
      Phys.step(rx, tRx, 90, 15, dt);
      Phys.step(ry, tRy, 90, 15, dt);
      clockNodes.forEach((node) => {
        if (!node.tilt) return;
        node.tilt.style.setProperty('--crx', `${rx.x.toFixed(2)}deg`);
        node.tilt.style.setProperty('--cry', `${ry.x.toFixed(2)}deg`);
      });
      const calm = Math.abs(rx.x - tRx) < 0.05 && Math.abs(rx.v) < 0.5
        && Math.abs(ry.x - tRy) < 0.05 && Math.abs(ry.v) < 0.5;
      if (calm) { rx.x = tRx; ry.x = tRy; rx.v = 0; ry.v = 0; return false; }
      return true;
    }
  };

  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || Phys.reduced()) return;
    const px = clamp((event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2, -1, 1);
    const py = clamp((event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2, -1, 1);
    tRx = 14 - py * 11;
    tRy = -20 + px * 17;
    Phys.add(body);
  }, { passive: true });

  const release = () => { tRx = 14; tRy = -20; Phys.add(body); };
  document.documentElement.addEventListener('pointerleave', release);
  window.addEventListener('blur', release);
}

/* ============================================================
   PHYSICS EVERYWHERE — tilt, magnetic hover, press bounce
   ============================================================ */
const PHYS_TILT = '.stat-card, .panel, .smart-card, .auto-card, .alarm-card, .mini-game, .game-card, .game-panel, '
  + '.chart-card, .habit-panel, .breakdown-col, .intro-step, .home-points, .home-faq, .auth-preview, .auth-card, '
  + '.coach-dock-panel, .hs-stage';
const PHYS_MAGNET = '.btn, .icon-btn, .chip-btn, .nav-link, .status-pill, .hs-dot, .hs-open, .avatar-btn, '
  + '.human-avatar-btn, .start-link, .swatch-btn, .emoji-btn';
const PHYS_PRESS = 'button, a.btn, .btn, .chip-btn, [role="button"], .nav-link, .habit-check, .habit-edit, '
  + '.game-card, .hs-item, .hs-open, .swatch-btn, .emoji-btn, .status-pill, .start-link, .avatar-btn, '
  + '.human-avatar-btn, .mini-tile, .tap-tile';

let physBound = false;

function initPhysics() {
  if (typeof window === 'undefined' || !document.body || physBound) return;
  physBound = true;
  const fine = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);

  /* ----- Card 3D tilt ----- */
  let tiltEl = null;
  let tiltBody = null;

  function makeTiltBody(el) {
    const rx = { x: 0, v: 0 };
    const ry = { x: 0, v: 0 };
    const body = {
      tRx: 0,
      tRy: 0,
      max: 3.6,
      apply() {
        if (Math.abs(rx.x) < 0.02 && Math.abs(ry.x) < 0.02) {
          el.style.transform = '';
          el.classList.remove('phys-tilting');
        } else {
          el.style.transform = `perspective(950px) rotateX(${rx.x.toFixed(2)}deg) rotateY(${ry.x.toFixed(2)}deg)`;
        }
      },
      update(dt) {
        if (!Phys.visible(el) || Phys.reduced()) { body.tRx = 0; body.tRy = 0; }
        Phys.step(rx, body.tRx, 150, 16, dt);
        Phys.step(ry, body.tRy, 150, 16, dt);
        const calmX = Math.abs(rx.x - body.tRx) < 0.02 && Math.abs(rx.v) < 0.12;
        const calmY = Math.abs(ry.x - body.tRy) < 0.02 && Math.abs(ry.v) < 0.12;
        if (calmX && calmY) {
          rx.x = body.tRx; ry.x = body.tRy; rx.v = 0; ry.v = 0;
          body.apply();
          return false;
        }
        body.apply();
        return true;
      }
    };
    return body;
  }

  function clearTilt() {
    if (tiltBody) {
      tiltBody.tRx = 0;
      tiltBody.tRy = 0;
      Phys.add(tiltBody);
    }
    tiltEl = null;
    tiltBody = null;
  }

  function onTiltMove(event) {
    if (!fine || event.pointerType === 'touch' || Phys.reduced()) { clearTilt(); return; }
    const el = event.target && event.target.closest ? event.target.closest(PHYS_TILT) : null;
    if (!el || !Phys.visible(el)) { clearTilt(); return; }
    if (el !== tiltEl) {
      if (tiltBody) {
        tiltBody.tRx = 0;
        tiltBody.tRy = 0;
        Phys.add(tiltBody);
      }
      tiltEl = el;
      tiltBody = makeTiltBody(el);
      el.classList.add('phys-tilting');
    }
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    const py = clamp(((event.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    tiltBody.max = rect.height > 430 ? 1.8 : 3.6;
    tiltBody.tRx = -py * tiltBody.max;
    tiltBody.tRy = px * tiltBody.max;
    Phys.add(tiltBody);
  }

  /* ----- Magnetic hover ----- */
  let magEl = null;
  let magBody = null;

  function makeMagBody(el) {
    const tx = { x: 0, v: 0 };
    const ty = { x: 0, v: 0 };
    const body = {
      tX: 0,
      tY: 0,
      update(dt) {
        if (!Phys.visible(el) || Phys.reduced()) { body.tX = 0; body.tY = 0; }
        Phys.step(tx, body.tX, 260, 22, dt);
        Phys.step(ty, body.tY, 260, 22, dt);
        const calmX = Math.abs(tx.x - body.tX) < 0.01 && Math.abs(tx.v) < 0.06;
        const calmY = Math.abs(ty.x - body.tY) < 0.01 && Math.abs(ty.v) < 0.06;
        if (calmX && calmY) {
          tx.x = body.tX; ty.x = body.tY; tx.v = 0; ty.v = 0;
          if (body.tX === 0 && body.tY === 0) el.style.translate = '';
          return false;
        }
        el.style.translate = `${tx.x.toFixed(2)}px ${ty.x.toFixed(2)}px`;
        return true;
      }
    };
    return body;
  }

  function clearMag() {
    if (magBody) {
      magBody.tX = 0;
      magBody.tY = 0;
      Phys.add(magBody);
    }
    magEl = null;
    magBody = null;
  }

  function onMagMove(event) {
    if (!fine || event.pointerType === 'touch' || Phys.reduced()) { clearMag(); return; }
    const el = event.target && event.target.closest ? event.target.closest(PHYS_MAGNET) : null;
    if (el && (el.disabled || el.getAttribute('aria-disabled') === 'true')) { clearMag(); return; }
    if (el !== magEl) {
      if (magBody) {
        magBody.tX = 0;
        magBody.tY = 0;
        Phys.add(magBody);
      }
      magEl = el;
      magBody = el ? makeMagBody(el) : null;
    }
    if (!magBody) return;
    const rect = magEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const max = 3.2;
    magBody.tX = clamp((event.clientX - (rect.left + rect.width / 2)) * 0.22, -max, max);
    magBody.tY = clamp((event.clientY - (rect.top + rect.height / 2)) * 0.22, -max, max);
    Phys.add(magBody);
  }

  /* ----- Press and release bounce ----- */
  const presses = new Map();
  let pressedEl = null;

  function makePressBody(el) {
    const sc = { x: 1, v: 0 };
    const body = {
      target: 1,
      k: 460,
      c: 26,
      update(dt) {
        if (!el.isConnected || Phys.reduced()) { body.target = 1; sc.x = 1; el.style.scale = ''; return false; }
        Phys.step(sc, body.target, body.k, body.c, dt);
        const calm = Math.abs(sc.x - body.target) < 0.002 && Math.abs(sc.v) < 0.02;
        if (calm) {
          sc.x = body.target;
          sc.v = 0;
          if (body.target === 1) {
            el.style.scale = '';
            return false;
          }
        }
        el.style.scale = sc.x.toFixed(3);
        return !calm;
      }
    };
    return body;
  }

  function pressDown(el) {
    if (!el) return;
    let body = presses.get(el);
    if (!body) {
      body = makePressBody(el);
      presses.set(el, body);
    }
    body.target = 0.93;
    body.k = 520;
    body.c = 28;
    Phys.add(body);
  }

  function pressUp(el) {
    if (!el) return;
    const body = presses.get(el);
    if (!body) return;
    body.target = 1;
    body.k = 320;
    body.c = 12;
    Phys.add(body);
  }

  function releasePress() {
    if (pressedEl) {
      pressUp(pressedEl);
      pressedEl = null;
    }
  }

  document.addEventListener('pointermove', (event) => {
    onTiltMove(event);
    onMagMove(event);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', clearTilt);
  document.documentElement.addEventListener('pointerleave', clearMag);
  window.addEventListener('blur', clearTilt);
  window.addEventListener('blur', clearMag);

  document.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button !== 0) return;
    if (Phys.reduced()) return;
    const target = event.target;
    if (!target || !target.closest) return;
    const el = target.closest(PHYS_PRESS);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    pressDown(el);
    pressedEl = el;
  }, { passive: true });
  document.addEventListener('pointerup', releasePress, { passive: true });
  document.addEventListener('pointercancel', releasePress, { passive: true });
  window.addEventListener('blur', releasePress);

  document.addEventListener('keydown', (event) => {
    if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    const active = document.activeElement;
    const el = active && active.closest ? active.closest(PHYS_PRESS) : null;
    if (el) pressDown(el);
  });
  document.addEventListener('keyup', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const active = document.activeElement;
    const el = active && active.closest ? active.closest(PHYS_PRESS) : null;
    if (el) pressUp(el);
  });

  initPhysField();
}

/* ============================================================
   FLOATING FIELD — light dust with gravity, bounce, pointer push
   ============================================================ */
function initPhysField() {
  const shell = $('appShell');
  const depth = $('bgDepth');
  if (!shell || !depth) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'phys-field';
  canvas.id = 'physField';
  canvas.setAttribute('aria-hidden', 'true');
  depth.appendChild(canvas);
  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  if (!ctx) return;

  let w = 0;
  let h = 0;
  let dpr = 1;
  let parts = [];
  let raf = 0;
  let lastT = 0;
  let frameCount = 0;
  let accent = '22, 74, 242';
  const pointer = { x: -9999, y: -9999 };

  function readAccent() {
    try {
      accent = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim() || accent;
    } catch (err) { /* keep the old color */ }
  }

  function spawn(i) {
    const r = 3 + Math.random() * 5;
    return {
      x: r + 8 + Math.random() * Math.max(1, w - (r + 8) * 2),
      y: r + 8 + Math.random() * Math.max(1, h - (r + 8) * 2),
      vx: (Math.random() - 0.5) * 46,
      vy: (Math.random() - 0.5) * 34,
      r,
      square: i % 3 === 0,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.9
    };
  }

  function resize() {
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = w < 600 ? 8 : 16;
    if (parts.length !== want) {
      parts = [];
      for (let i = 0; i < want; i += 1) parts.push(spawn(i));
    }
  }

  function canRun() {
    return !document.hidden && !shell.hidden && !Phys.reduced();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    parts.forEach((p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = `rgba(${accent}, .16)`;
      if (p.square) ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
      else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function tick(now) {
    raf = 0;
    if (!canRun()) { lastT = 0; ctx.clearRect(0, 0, w, h); return; }
    const dt = lastT ? Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)) : 0.016;
    lastT = now;
    frameCount += 1;
    if (frameCount % 90 === 0) readAccent();
    const gravity = 26;
    parts.forEach((p) => {
      p.vy += gravity * dt;
      const dx = p.x - pointer.x;
      const dy = p.y - pointer.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 < 15000 && dist2 > 1) {
        const dist = Math.sqrt(dist2);
        const force = (122 - dist) / 122;
        p.vx += (dx / dist) * 620 * force * dt;
        p.vy += (dy / dist) * 620 * force * dt;
      }
      p.vx *= Math.exp(-0.55 * dt);
      p.vy *= Math.exp(-0.12 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const floor = h - p.r - 6;
      const ceil = p.r + 6;
      const left = p.r + 6;
      const right = w - p.r - 6;
      if (p.y > floor) {
        p.y = floor;
        p.vy = -Math.abs(p.vy) * 0.78;
        p.vx *= 0.94;
        if (Math.abs(p.vy) < 6) p.vy -= 18;
      }
      if (p.y < ceil) { p.y = ceil; p.vy = Math.abs(p.vy) * 0.78; }
      if (p.x < left) { p.x = left; p.vx = Math.abs(p.vx) * 0.82; }
      if (p.x > right) { p.x = right; p.vx = -Math.abs(p.vx) * 0.82; }
    });
    draw();
    raf = requestAnimationFrame(tick);
  }

  function start() {
    if (raf || !canRun()) return;
    lastT = 0;
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    lastT = 0;
    ctx.clearRect(0, 0, w, h);
  }

  resize();
  readAccent();
  window.addEventListener('resize', () => { resize(); lastT = 0; }, { passive: true });
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.x = -9999; pointer.y = -9999; });
  document.addEventListener('pointerdown', (event) => {
    if (!canRun()) return;
    parts.forEach((p) => {
      const dx = p.x - event.clientX;
      const dy = p.y - event.clientY;
      const dist2 = dx * dx + dy * dy;
      if (dist2 < 40000 && dist2 > 1) {
        const dist = Math.sqrt(dist2);
        const force = (200 - dist) / 200;
        p.vx += (dx / dist) * 520 * force;
        p.vy += (dy / dist) * 520 * force;
      }
    });
  }, { passive: true });
  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver(() => { if (canRun()) start(); else stop(); });
    obs.observe(shell, { attributes: true, attributeFilter: ['hidden'] });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-theme'] });
  }
  document.addEventListener('visibilitychange', () => { if (canRun()) start(); else stop(); });
  start();
}
