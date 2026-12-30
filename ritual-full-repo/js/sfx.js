/* Ritual — tap sounds and voice feedback (works offline, no files needed) */

let sfxAudio = null;

function soundAllowed() {
  return !account || !account.settings || account.settings.sound !== false;
}

function voiceAllowed() {
  return (!account || !account.settings || account.settings.voice !== false)
    && typeof window !== 'undefined'
    && 'speechSynthesis' in window
    && typeof window.SpeechSynthesisUtterance !== 'undefined';
}

function sfxContext() {
  if (!soundAllowed()) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sfxAudio) {
    try { sfxAudio = new Ctx(); } catch (err) { return null; }
  }
  if (sfxAudio.state === 'suspended') {
    try { sfxAudio.resume().catch(() => {}); } catch (err) { /* ignore */ }
  }
  return sfxAudio;
}

function sfxTone(freq, endFreq, duration, type, gain, delay) {
  const ctx = sfxContext();
  if (!ctx) return;
  const t = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type || 'triangle';
  osc.frequency.setValueAtTime(Math.max(20, freq), t);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain || 0.07, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.03);
}

/* Short click for every tap */
function playTap() {
  sfxTone(560, 320, 0.09, 'triangle', 0.06);
}

/* Softer pop for small picks */
function playPop() {
  sfxTone(420, 620, 0.08, 'sine', 0.06);
}

/* Rising two-note chime for good results */
function playSuccess() {
  sfxTone(660, 880, 0.14, 'triangle', 0.08, 0);
  sfxTone(880, 1240, 0.18, 'triangle', 0.07, 0.09);
}

/* Low blip for a miss or undo */
function playFail() {
  sfxTone(260, 170, 0.18, 'sawtooth', 0.045, 0);
}

/* Alarm pattern: repeats until the alarm is stopped or snoozed */
let alarmLoop = null;
let alarmAudio = null;
function alarmContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!alarmAudio) { try { alarmAudio = new Ctx(); } catch (err) { return null; } }
  if (alarmAudio.state === 'suspended') {
    try { alarmAudio.resume().catch(() => {}); } catch (err) { /* ignore */ }
  }
  return alarmAudio;
}
function alarmBeep(ctx, at, freq, dur, gain) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.04);
}
function playAlarmPattern() {
  stopAlarmPattern();
  const ctx = alarmContext();
  if (ctx) {
    const ring = () => {
      const t = ctx.currentTime + 0.02;
      [0, 0.2, 0.4].forEach((offset, i) => {
        alarmBeep(ctx, t + offset, 880 + i * 60, 0.16, 0.11);
        alarmBeep(ctx, t + offset, 1320, 0.16, 0.05);
      });
    };
    ring();
    alarmLoop = setInterval(ring, 1500);
  }
  try { if (navigator.vibrate) navigator.vibrate([320, 160, 320, 160, 320]); } catch (err) { /* ignore */ }
}
function stopAlarmPattern() {
  if (alarmLoop) { clearInterval(alarmLoop); alarmLoop = null; }
  try { if (navigator.vibrate) navigator.vibrate(0); } catch (err) { /* ignore */ }
}

/* Speak a short line with the device voice */
function speak(text, options) {
  if (!voiceAllowed()) return;
  const line = String(text == null ? '' : text).trim();
  if (!line) return;
  try {
    window.speechSynthesis.cancel();
    const u = new window.SpeechSynthesisUtterance(line.slice(0, 180));
    u.lang = 'en-US';
    u.rate = options && options.rate ? options.rate : 1.03;
    u.pitch = options && options.pitch ? options.pitch : 1.05;
    u.volume = options && options.volume != null ? options.volume : 0.95;
    window.speechSynthesis.speak(u);
  } catch (err) { /* voice is optional */ }
}

function stopSpeech() {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch (err) { /* ignore */ }
}

const TAP_TARGETS = 'button, a[href], summary, label.switch, [role="button"], [data-action], [data-coach-ask], [data-period], [data-chart], [data-setting], [data-accent], [data-tile], [data-card], [data-emoji], [data-color], [data-hs-dot], [data-hs-item], [data-hs-act], [data-mini]';

function isTapTarget(el) {
  return !!(el && el.closest && el.closest(TAP_TARGETS));
}

/* Light haptic pulse on phones (ignored on devices without vibration) */
function hapticTap(ms) {
  try {
    if (!navigator.vibrate) return;
    if (account && account.settings && account.settings.haptic === false) return;
    navigator.vibrate(ms || 8);
  } catch (err) { /* haptics are optional */ }
}

function initTapSounds() {
  document.addEventListener('pointerdown', (event) => {
    if (event.button != null && event.button !== 0) return;
    if (isTapTarget(event.target)) { playTap(); hapticTap(8); }
  }, { passive: true, capture: true });
  /* Keyboard activation (Enter or Space) also gives a tap sound. */
  document.addEventListener('click', (event) => {
    if (event.detail === 0 && isTapTarget(event.target)) playTap();
  }, true);
}
