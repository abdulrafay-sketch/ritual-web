/* Ritual — weather look: detects local weather and changes colors + animations */

const WEATHER_KEY = 'ritual.weather.v1';
const GEO_KEY = 'ritual.geo.v1';
const WEATHER_TTL_MS = 45 * 60 * 1000;
const GEO_TTL_MS = 12 * 60 * 60 * 1000;
const WEATHER_KINDS = ['clear', 'night', 'cloudy', 'rain', 'storm', 'snow', 'fog'];
const WEATHER_ICONS = { clear: '☀️', night: '🌙', cloudy: '⛅', rain: '🌧️', storm: '⛈️', snow: '❄️', fog: '🌫️' };
const WEATHER_LABELS = { clear: 'Clear', night: 'Clear night', cloudy: 'Cloudy', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', fog: 'Fog' };

let weatherState = { kind: '', temp: null, place: '', code: null, at: 0, source: '' };
let weatherBusy = false;
let weatherTimer = null;
let weatherBound = false;
let depthBound = false;

function weatherLookAllowed() {
  return !account || !account.settings || account.settings.weatherLook !== false;
}

function fallbackWeatherKind() {
  const h = new Date().getHours();
  return h >= 6 && h < 19 ? 'clear' : 'night';
}

function weatherKindFromCode(code, isDay) {
  const c = Number(code);
  if (c === 0 || c === 1) return isDay ? 'clear' : 'night';
  if (c === 2 || c === 3) return 'cloudy';
  if (c === 45 || c === 48) return 'fog';
  if ((c >= 51 && c <= 57) || (c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c >= 95) return 'storm';
  return isDay ? 'clear' : 'night';
}

function readWeatherCache() {
  try {
    const c = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null');
    if (c && typeof c === 'object' && WEATHER_KINDS.includes(c.kind)) return c;
  } catch (err) { /* ignore */ }
  return null;
}

function saveWeatherCache() {
  try { localStorage.setItem(WEATHER_KEY, JSON.stringify(weatherState)); } catch (err) { /* ignore */ }
}

async function weatherFetchJson(url, ms) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => { try { if (ctrl) ctrl.abort(); } catch (err) { /* ignore */ } }, ms || 6000);
  try {
    const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function readGeoCache() {
  try {
    const c = JSON.parse(localStorage.getItem(GEO_KEY) || 'null');
    if (c && Date.now() - c.at < GEO_TTL_MS && Number.isFinite(c.lat) && Number.isFinite(c.lon)) return c;
  } catch (err) { /* ignore */ }
  return null;
}

function deviceCoords() {
  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    const timer = setTimeout(() => done(null), 7000);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          done({ lat: pos.coords.latitude, lon: pos.coords.longitude, place: '', source: 'device' });
        },
        () => { clearTimeout(timer); done(null); },
        { timeout: 6500, maximumAge: 15 * 60 * 1000 }
      );
    } catch (err) {
      clearTimeout(timer);
      done(null);
    }
  });
}

async function ipCoords() {
  const data = await weatherFetchJson('https://ipwho.is/', 5000);
  if (data && data.success !== false && Number.isFinite(Number(data.latitude)) && Number.isFinite(Number(data.longitude))) {
    return {
      lat: Number(data.latitude),
      lon: Number(data.longitude),
      place: String(data.city || data.region || ''),
      source: 'ip'
    };
  }
  const alt = await weatherFetchJson('https://get.geojs.io/v1/ip/geo.json', 5000);
  if (alt && Number.isFinite(Number(alt.latitude)) && Number.isFinite(Number(alt.longitude))) {
    return {
      lat: Number(alt.latitude),
      lon: Number(alt.longitude),
      place: String(alt.city || alt.region || ''),
      source: 'ip'
    };
  }
  return null;
}

async function getCoords(manual) {
  const cached = readGeoCache();
  if (cached) return cached;
  let geo = null;
  let perm = '';
  try {
    if (navigator.permissions && navigator.permissions.query) {
      const st = await navigator.permissions.query({ name: 'geolocation' });
      perm = st.state;
    }
  } catch (err) { perm = ''; }
  if (manual || perm === 'granted') geo = await deviceCoords();
  if (!geo) geo = await ipCoords();
  if (geo) {
    try { localStorage.setItem(GEO_KEY, JSON.stringify({ ...geo, at: Date.now() })); } catch (err) { /* ignore */ }
  }
  return geo;
}

async function fetchWeather(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code,is_day,wind_speed_10m&timezone=auto`;
  const data = await weatherFetchJson(url, 7000);
  if (!data || !data.current) return null;
  return {
    temp: Number(data.current.temperature_2m),
    code: Number(data.current.weather_code),
    isDay: Number(data.current.is_day) !== 0
  };
}

async function refreshWeather(manual) {
  if (!weatherLookAllowed()) {
    if (manual) toast('Turn on Weather look first.', 'pin');
    applyWeatherLook();
    return;
  }
  if (weatherBusy) return;
  weatherBusy = true;
  updateWeatherStatus('Reading the weather…');
  try {
    const geo = await getCoords(Boolean(manual));
    let data = null;
    if (geo) data = await fetchWeather(geo.lat, geo.lon);
    if (data && Number.isFinite(data.temp)) {
      weatherState = {
        kind: weatherKindFromCode(data.code, data.isDay),
        temp: data.temp,
        place: geo && geo.place ? geo.place : '',
        code: data.code,
        at: Date.now(),
        source: (geo && geo.source) || 'api'
      };
    } else {
      weatherState = { kind: fallbackWeatherKind(), temp: null, place: '', code: null, at: Date.now(), source: 'clock' };
    }
    saveWeatherCache();
    applyWeatherLook();
    if (manual) {
      if (data && Number.isFinite(data.temp)) {
        toast(`Weather look: ${WEATHER_LABELS[weatherState.kind]}. ${Math.round(data.temp)}°C${weatherState.place ? ` in ${weatherState.place}` : ''}.`, 'cloud');
      } else {
        toast('Weather service is not reachable. The look follows your local time.', 'cloud-off');
      }
    }
  } catch (err) {
    weatherState = { kind: fallbackWeatherKind(), temp: null, place: '', code: null, at: Date.now(), source: 'clock' };
    applyWeatherLook();
    if (manual) toast('Weather is not available right now. The look follows your local time.', 'cloud-off');
  } finally {
    weatherBusy = false;
  }
}

function applyWeatherLook() {
  const root = document.documentElement;
  if (!weatherLookAllowed()) {
    delete root.dataset.weather;
    const fx = $('wxFx');
    if (fx) { fx.innerHTML = ''; fx.dataset.kind = ''; }
    paintWeatherPill();
    updateWeatherStatus();
    return;
  }
  if (!weatherState.kind) {
    const cached = readWeatherCache();
    weatherState = cached || { kind: fallbackWeatherKind(), temp: null, place: '', code: null, at: 0, source: 'clock' };
  }
  root.dataset.weather = weatherState.kind;
  renderWeatherFx(weatherState.kind);
  paintWeatherPill();
  updateWeatherStatus();
}

function paintWeatherPill() {
  const pill = $('wxPill');
  if (!pill) return;
  if (!weatherLookAllowed()) { pill.hidden = true; return; }
  pill.hidden = false;
  const icon = $('wxIcon');
  const label = $('wxLabel');
  if (icon) icon.textContent = WEATHER_ICONS[weatherState.kind] || '🌤️';
  const name = WEATHER_LABELS[weatherState.kind] || 'Weather';
  const temp = weatherState.temp != null && Number.isFinite(weatherState.temp) ? `${Math.round(weatherState.temp)}°C` : '';
  if (label) label.textContent = temp || name;
  const place = weatherState.place ? ` in ${weatherState.place}` : '';
  const note = weatherState.source === 'clock' ? ' (no data: local time used)' : '';
  pill.title = `${name}${place}${note}. Press to refresh.`;
  pill.setAttribute('aria-label', `Weather look: ${name}${temp ? `, ${temp}` : ''}. Press to refresh.`);
}

function updateWeatherStatus(msg) {
  const el = $('weatherStatus');
  if (!el) return;
  if (typeof msg === 'string') { el.textContent = msg; return; }
  if (!weatherLookAllowed()) { el.textContent = 'Weather look is off.'; return; }
  const name = WEATHER_LABELS[weatherState.kind] || 'Weather';
  const temp = weatherState.temp != null && Number.isFinite(weatherState.temp) ? ` · ${Math.round(weatherState.temp)}°C` : '';
  const place = weatherState.place ? ` · ${weatherState.place}` : '';
  const src = weatherState.source === 'clock' ? ' (no data: local time used)' : '';
  el.textContent = `Look: ${name}${temp}${place}${src}.`;
}

function onWeatherToggle(on) {
  if (on) {
    toast('Weather look is on.', 'cloud');
    if (!weatherState.at || Date.now() - weatherState.at > WEATHER_TTL_MS) refreshWeather(false);
    else applyWeatherLook();
  }
  updateWeatherStatus();
}

/* ---------- Weather animation layer ---------- */
function wxSpan(cls, styles) {
  const s = document.createElement('span');
  s.className = cls;
  if (styles) Object.keys(styles).forEach((k) => { s.style.setProperty(k, styles[k]); });
  return s;
}

function renderWeatherFx(kind) {
  const fx = $('wxFx');
  if (!fx) return;
  const shell = $('appShell');
  if (!shell || shell.hidden) {
    if (fx.dataset.kind) { fx.dataset.kind = ''; fx.innerHTML = ''; }
    return;
  }
  if (fx.dataset.kind === kind) return;
  fx.dataset.kind = kind;
  fx.innerHTML = '';
  const tint = document.createElement('div');
  tint.className = 'wx-tint';
  fx.appendChild(tint);
  if (kind === 'rain' || kind === 'storm') {
    const count = 10;
    for (let i = 0; i < count; i += 1) {
      fx.appendChild(wxSpan('wx-drop', {
        left: `${(Math.random() * 100).toFixed(1)}%`,
        'animation-delay': `${(-Math.random() * 1.6).toFixed(2)}s`,
        'animation-duration': `${(1.2 + Math.random() * 1.1).toFixed(2)}s`,
        opacity: (0.3 + Math.random() * 0.4).toFixed(2)
      }));
    }
    if (kind === 'storm') fx.appendChild(wxSpan('wx-flash'));
  }
  if (kind === 'snow') {
    for (let i = 0; i < 10; i += 1) {
      fx.appendChild(wxSpan('wx-flake', {
        left: `${(Math.random() * 100).toFixed(1)}%`,
        'animation-delay': `${(-Math.random() * 9).toFixed(2)}s`,
        'animation-duration': `${(7 + Math.random() * 6).toFixed(2)}s`,
        '--drift': `${(Math.random() * 80 - 40).toFixed(0)}px`,
        scale: (0.6 + Math.random() * 0.8).toFixed(2)
      }));
    }
  }
  if (kind === 'cloudy') {
    for (let i = 0; i < 3; i += 1) {
      fx.appendChild(wxSpan('wx-cloud', {
        '--top': `${(3 + i * 11 + Math.random() * 4).toFixed(0)}%`,
        '--dur': `${64 + i * 20}s`,
        '--delay': `${-i * 22}s`,
        '--scale': (0.8 + i * 0.28).toFixed(2)
      }));
    }
  }
  if (kind === 'fog') {
    for (let i = 0; i < 3; i += 1) {
      const band = wxSpan('wx-fog', { 'animation-delay': `${-i * 9}s` });
      band.style.top = `${16 + i * 27}%`;
      fx.appendChild(band);
    }
  }
  if (kind === 'clear') {
    fx.appendChild(wxSpan('wx-sun'));
    fx.appendChild(wxSpan('wx-halo'));
  }
  if (kind === 'night') {
    for (let i = 0; i < 10; i += 1) {
      fx.appendChild(wxSpan('wx-star', {
        left: `${(Math.random() * 100).toFixed(1)}%`,
        top: `${(Math.random() * 58).toFixed(1)}%`,
        'animation-delay': `${(-Math.random() * 5).toFixed(2)}s`,
        'animation-duration': `${(2.8 + Math.random() * 4).toFixed(2)}s`
      }));
    }
    fx.appendChild(wxSpan('wx-moon'));
    fx.appendChild(wxSpan('wx-halo'));
  }
}

/* ---------- Background depth parallax ---------- */
function initDepthParallax() {
  if (depthBound) return;
  depthBound = true;
  const depth = $('bgDepth');
  if (!depth) return;
  let raf = 0;
  let lastT = 0;
  let px = 0;
  let py = 0;
  let tpx = 0;
  let tpy = 0;
  // Smooth, time-based follow so the depth layers move with the same softness on every screen.
  const paint = (now) => {
    raf = 0;
    if (document.documentElement.dataset.motion === 'reduced') {
      px = tpx;
      py = tpy;
      lastT = 0;
    } else {
      const dt = lastT && now ? Math.min(0.05, Math.max(0.001, (now - lastT) / 1000)) : 0.016;
      lastT = now || 0;
      const k = 1 - Math.exp(-dt * 6.5);
      px += (tpx - px) * k;
      py += (tpy - py) * k;
    }
    depth.style.setProperty('--px', px.toFixed(3));
    depth.style.setProperty('--py', py.toFixed(3));
    if (Math.abs(tpx - px) > 0.002 || Math.abs(tpy - py) > 0.002) {
      raf = requestAnimationFrame(paint);
    } else {
      lastT = 0;
    }
  };
  window.addEventListener('pointermove', (event) => {
    if (document.documentElement.dataset.motion === 'reduced') return;
    const shell = $('appShell');
    if (!shell || shell.hidden) return;
    tpx = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
    tpy = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
    if (!raf) raf = requestAnimationFrame(paint);
  }, { passive: true });
  window.addEventListener('scroll', () => {
    if (document.documentElement.dataset.motion === 'reduced') return;
    const shell = $('appShell');
    if (!shell || shell.hidden) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    depth.style.setProperty('--sy', Math.min(1, Math.max(0, window.scrollY / max)).toFixed(3));
  }, { passive: true });
}

/* ---------- Init ---------- */
function initWeatherLook() {
  if (weatherBound) return;
  weatherBound = true;
  let fx = $('wxFx');
  if (!fx) {
    fx = document.createElement('div');
    fx.id = 'wxFx';
    fx.className = 'wx-fx';
    fx.setAttribute('aria-hidden', 'true');
    document.body.appendChild(fx);
  }
  const btn = $('weatherRefreshBtn');
  if (btn) btn.addEventListener('click', () => refreshWeather(true));
  initDepthParallax();
  const cached = readWeatherCache();
  weatherState = cached || { kind: fallbackWeatherKind(), temp: null, place: '', code: null, at: 0, source: 'clock' };
  applyWeatherLook();
  if (!cached || Date.now() - cached.at > WEATHER_TTL_MS) refreshWeather(false);
  if (weatherTimer) clearInterval(weatherTimer);
  weatherTimer = setInterval(() => { refreshWeather(false); }, 30 * 60 * 1000);
}

function onEnterWeather() {
  applyWeatherLook();
  const cached = readWeatherCache();
  if (weatherLookAllowed() && (!cached || Date.now() - cached.at > WEATHER_TTL_MS)) refreshWeather(false);
}
