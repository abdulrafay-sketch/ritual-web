/* Ritual — analytics: periods, insights, SVG charts */

function buildPeriod(period, offset) {
  const today = todayDate();
  const todayK = dateKey(today);
  const weekStart = account.settings.weekStart;
  let start, end;
  if (period === 'month') {
    start = new Date(today.getFullYear(), today.getMonth() + offset, 1, 12);
    end = new Date(today.getFullYear(), today.getMonth() + offset + 1, 0, 12);
  } else {
    start = addDays(startOfWeek(today, weekStart), 7 * offset);
    end = addDays(start, 6);
  }
  const n = daysBetween(start, end) + 1;
  const days = [];
  for (let i = 0; i < n; i += 1) {
    const date = addDays(start, i);
    const key = dateKey(date);
    const st = dayStats(key);
    const future = key > todayK;
    days.push({
      date,
      key,
      dayNum: date.getDate(),
      weekday: date.getDay(),
      total: st.total,
      done: st.done,
      pct: st.pct,
      future,
      noData: st.total === 0
    });
  }
  return { period, offset, start, end, days, todayK, isCurrent: offset === 0 };
}

function buildInsights(p) {
  const valid = p.days.filter((d) => !d.future && d.total > 0);
  let checkins = 0;
  let best = null;
  let perfect = 0;
  p.days.forEach((d) => {
    if (d.future) return;
    checkins += d.done;
    if (d.total > 0 && d.done === d.total) perfect += 1;
    if (d.done > 0 && (!best || d.pct > best.pct)) best = d;
  });
  const avg = valid.length ? Math.round(valid.reduce((sum, d) => sum + d.pct, 0) / valid.length) : null;
  // Compare with the period just before this one, so the trend uses the same kind of days.
  const prevPeriod = buildPeriod(p.period, p.offset - 1);
  const prevValid = prevPeriod.days.filter((d) => !d.future && d.total > 0);
  const prevAvg = prevValid.length ? Math.round(prevValid.reduce((sum, d) => sum + d.pct, 0) / prevValid.length) : null;
  const trend = avg != null && prevAvg != null ? avg - prevAvg : null;
  return { avg, prevAvg, trend, checkins, best, perfect, validCount: valid.length };
}

function insightTilesHTML(ins, p) {
  const average = ins.avg == null ? '—' : `${ins.avg}%`;
  const bestValue = ins.best ? `${ins.best.pct}%` : '—';
  const bestNote = ins.best ? `${shortDate(ins.best.date)} · ${ins.best.done} of ${ins.best.total} done` : 'No check-ins yet';
  const avgNote = ins.validCount ? `Average over ${plural(ins.validCount, 'day')}` : 'No tracked days yet';
  const unit = p.period === 'month' ? 'month' : 'week';
  const trendValue = ins.trend == null ? '—' : `${ins.trend > 0 ? '+' : ''}${ins.trend} pts`;
  const trendNote = ins.trend == null
    ? 'No earlier data to compare'
    : ins.trend > 0 ? `Up from ${ins.prevAvg}% last ${unit}`
      : ins.trend < 0 ? `Down from ${ins.prevAvg}% last ${unit}`
        : `Same as last ${unit}`;
  return `
    <div class="insight-tile">
      <span class="insight-label">Completion rate</span>
      <div class="insight-value">${average}</div>
      <div class="insight-note">${avgNote}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Trend</span>
      <div class="insight-value">${trendValue}</div>
      <div class="insight-note">${trendNote}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Check-ins</span>
      <div class="insight-value">${ins.checkins}</div>
      <div class="insight-note">${ins.perfect ? plural(ins.perfect, 'perfect day') : `Total this ${p.period}`}</div>
    </div>
    <div class="insight-tile">
      <span class="insight-label">Best day</span>
      <div class="insight-value">${bestValue}</div>
      <div class="insight-note">${bestNote}</div>
    </div>`;
}

function renderAnalytics() {
  if (!account) return;
  const p = buildPeriod(view.period, view.offset);
  const ins = buildInsights(p);
  const periodName = view.period === 'month' ? 'Monthly' : 'Weekly';
  $('analysisTitle').textContent = `${periodName} analysis`;
  $$('#periodControl [data-period]').forEach((b) => {
    const on = b.dataset.period === view.period;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $$('#chartTypeControl [data-chart]').forEach((b) => {
    const on = b.dataset.chart === view.chartType;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('chartRangeChip').textContent = view.period === 'month'
    ? monthYear(new Date(p.start.getFullYear(), p.start.getMonth(), 1, 12))
    : weekRangeLabel(p.start, p.end);
  $('chartNext').disabled = view.offset >= 0;
  $('chartTodayBtn').hidden = view.offset === 0;
  if (view.offset < -1) {
    const unit = view.period === 'month' ? 'month' : 'week';
    $('chartTodayBtn').textContent = `${Math.abs(view.offset)} ${unit}s back`;
  } else if (view.offset === -1) {
    $('chartTodayBtn').textContent = view.period === 'month' ? 'Last month' : 'Last week';
  } else {
    $('chartTodayBtn').textContent = 'Back to now';
  }
  $('chartInsights').innerHTML = insightTilesHTML(ins, p);
  renderBreakdown(p);
  renderChart(p);
  if (typeof renderBoxChart === 'function') renderBoxChart();
}

function renderBreakdown(p) {
  const wrap = $('habitBreakdown');
  const rangeEl = $('breakdownRange');
  if (!account.habits.length) {
    rangeEl.textContent = view.period === 'week' ? 'This week' : 'This month';
    wrap.innerHTML = '<div class="breakdown-empty">Add a habit, then check it off during the day. Your per-habit progress will show up here.</div>';
    return;
  }
  rangeEl.textContent = p.isCurrent
    ? (view.period === 'week' ? 'This week' : 'This month')
    : (view.period === 'week' ? 'Selected week' : 'Selected month');
  const today = todayDate();
  const endDate = p.end.getTime() > today.getTime() ? today : p.end;
  const endKey = dateKey(endDate);
  const items = account.habits.map((h) => {
    let fromDate = dateFromKey(h.createdAt);
    if (fromDate.getTime() < p.start.getTime()) fromDate = p.start;
    const fromKey = dateKey(fromDate);
    const eligible = fromKey <= endKey ? daysBetween(fromDate, endDate) + 1 : 0;
    const count = eligible > 0 ? habitDoneCountBetween(h.id, fromKey, endKey) : 0;
    const pct = eligible > 0 ? Math.round((count / eligible) * 100) : 0;
    return { h, count, eligible, pct };
  }).sort((a, b) => b.pct - a.pct || a.h.order - b.h.order);

  wrap.innerHTML = items.map(({ h, count, eligible, pct }) => `
    <div class="breakdown-item">
      <div class="breakdown-row">
        <span class="breakdown-name"><span class="dot" style="background:${h.color}"></span><span class="label">${esc(h.name)}</span></span>
        <span class="breakdown-count"><strong>${count}</strong> / ${eligible}</span>
      </div>
      <div class="breakdown-bar"><i style="width:${pct}%;background:${h.color}"></i></div>
    </div>`).join('');
}

/* ---------- Chart helpers ---------- */
function tooltipTitle(day) {
  return `${DOW_SHORT[day.weekday]}, ${MONTHS_SHORT[day.date.getMonth()]} ${day.dayNum}`;
}
function tooltipDetail(day) {
  if (day.future) return 'Not here yet';
  if (day.total === 0) return 'No habits yet on this day';
  return `${day.pct}% complete · ${day.done} of ${plural(day.total, 'habit')}`;
}
function chartEmptyHTML(icon, title, text, actionHtml = '') {
  return `<div class="chart-empty"><div class="chart-empty-icon"><svg class="icon"><use href="#i-${icon}"></use></svg></div><strong>${esc(title)}</strong><span>${esc(text)}</span>${actionHtml}</div>`;
}
function axisGrid(padL, top, base, W) {
  let out = '';
  [0, 25, 50, 75, 100].forEach((v) => {
    const y = base - (v / 100) * (base - top);
    out += `<line class="grid-line${v === 0 ? ' zero-line' : ''}" x1="${padL}" y1="${y.toFixed(2)}" x2="${W - 10}" y2="${y.toFixed(2)}"/>`;
    out += `<text class="axis-text" x="${padL - 8}" y="${(y + 3.8).toFixed(2)}" text-anchor="end">${v}%</text>`;
  });
  return out;
}
function xLabelIndexes(n, W) {
  const show = new Set();
  if (n <= 7) {
    for (let i = 0; i < n; i += 1) show.add(i);
    return show;
  }
  const marks = W < 430 ? [1, 10, 20, n] : [1, 5, 10, 15, 20, 25, n];
  marks.forEach((d) => { if (d >= 1 && d <= n) show.add(d - 1); });
  if (n === 31) {
    // "30" can sit too close to "31"; keep the 25th, then the last day.
    show.delete(29);
  }
  return show;
}
function xLabelsBar(p, padL, slot, base, W) {
  const show = xLabelIndexes(p.days.length, W);
  let out = '';
  p.days.forEach((d, i) => {
    if (!show.has(i)) return;
    const x = padL + slot * (i + 0.5);
    const label = p.period === 'week' ? DOW_SHORT[d.weekday] : String(d.dayNum);
    out += `<text class="axis-text" x="${x.toFixed(2)}" y="${base + 20}" text-anchor="middle">${label}</text>`;
  });
  return out;
}
function smoothLinePath(points, top, base) {
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  const p0 = points[0];
  let d = `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i - 1] || points[i];
    const b = points[i];
    const c = points[i + 1];
    const e = points[i + 2] || c;
    const c1x = b.x + (c.x - a.x) / 6;
    const c1y = clamp(b.y + (c.y - a.y) / 6, top, base);
    const c2x = c.x - (e.x - b.x) / 6;
    const c2y = clamp(c.y - (e.y - b.y) / 6, top, base);
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
  }
  return d;
}
function legendHTML(type, hasFuture, hasNoData) {
  const ghosts = [];
  if (hasFuture) ghosts.push('<span class="legend-item"><i class="legend-dot ghost"></i>Future day</span>');
  if (hasNoData) ghosts.push('<span class="legend-item"><i class="legend-dot ghost"></i>No habits yet</span>');
  if (type === 'heatmap') {
    return `<span class="legend-item">Less</span><span class="legend-scale">${[0.12, 0.3, 0.52, 0.74, 0.94].map((a) => `<i style="background:${rgba(account.settings.accent, a)}"></i>`).join('')}</span><span class="legend-item">More</span>${ghosts.join('')}`;
  }
  const dotClass = type === 'line' ? 'legend-dot line' : 'legend-dot';
  return `<span class="legend-item"><i class="${dotClass}"></i>Daily completion</span>${ghosts.join('')}<span class="legend-item" style="margin-left:auto">${view.period === 'week' ? '7 days' : 'Days of the month'}</span>`;
}

/* ---------- Main chart renderer ---------- */
function renderChart(periodArg) {
  if (!account) return;
  const p = periodArg || buildPeriod(view.period, view.offset);
  const area = $('chartArea');
  const legend = $('chartLegend');
  const W = Math.max(280, Math.round(area.clientWidth || 680));
  const H = 300;
  lastChartWidth = W;
  chartMeta = null;
  legend.innerHTML = '';
  const type = view.chartType;
  const accent = account.settings.accent;
  const rgb = hexToRgb(accent);
  const accentCss = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;

  if (!account.habits.length) {
    area.innerHTML = chartEmptyHTML('leaf', 'Your graph starts with one habit', 'Add something you want to do more often. Your week and month will grow from there.', '<button class="btn btn-primary btn-small" type="button" data-action="add-habit"><svg class="icon"><use href="#i-plus"></use></svg>Add a habit</button>');
    return;
  }
  const hasAny = p.days.some((d) => !d.future && d.total > 0);
  if (!hasAny) {
    const action = view.offset !== 0 ? '<button class="btn btn-ghost btn-small" type="button" data-action="chart-now"><svg class="icon"><use href="#i-right"></use></svg>Back to now</button>' : '';
    area.innerHTML = chartEmptyHTML('calendar', 'No tracked days here yet', view.offset !== 0 ? 'Your habits did not exist in this period. Step forward to see your progress.' : 'Check off a habit below and your graph will start to grow.', action);
    return;
  }
  const hasFuture = p.days.some((d) => d.future);
  const hasNoData = p.days.some((d) => !d.future && d.total === 0);
  const rangeText = view.period === 'month' ? monthYear(new Date(p.start.getFullYear(), p.start.getMonth(), 1, 12)) : weekRangeLabel(p.start, p.end);
  const chartKind = type === 'heatmap' ? 'heatmap' : type === 'line' ? 'line' : '3D bar';
  const aria = `${view.period === 'month' ? 'Monthly' : 'Weekly'} ${chartKind} chart for ${rangeText}`;
  const wrapOpen = `<div class="chart-wrap"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(aria)}">`;
  const wrapEnd = `</svg><div class="chart-tooltip" role="status" hidden></div></div>`;

  if (type === 'heatmap') {
    area.innerHTML = wrapOpen + drawHeatmapSvg(p, W, H, accent, rgb) + wrapEnd;
  } else if (type === 'line') {
    area.innerHTML = wrapOpen + drawLineSvg(p, W, H, accent, rgb, accentCss) + wrapEnd;
  } else {
    area.innerHTML = wrapOpen + drawBarSvg(p, W, H, accent, rgb, accentCss) + wrapEnd;
  }
  legend.innerHTML = legendHTML(type, hasFuture, hasNoData);

  const svg = area.querySelector('.chart-svg');
  if (svg) {
    svg.addEventListener('pointermove', handleChartPointer);
    svg.addEventListener('pointerdown', handleChartPointer);
    svg.addEventListener('pointerleave', hideChartTooltip);
  }
}

function drawBarSvg(p, W, H, accent, rgb, accentCss) {
  const padL = 40, padR = 10, top = 28, base = H - 30;
  const plotW = W - padL - padR;
  const n = p.days.length;
  const slot = plotW / n;
  const barW = Math.min(n <= 7 ? 44 : 24, Math.max(3, slot * 0.56));
  const items = [];
  let bars = '';
  // 3D bar faces: a lighter top and a darker side, both in the accent color.
  const mix = (t, white) => {
    const ch = (c) => Math.round(white ? c + (255 - c) * t : c * (1 - t));
    return `rgb(${ch(rgb.r)}, ${ch(rgb.g)}, ${ch(rgb.b)})`;
  };
  const topFill = mix(0.4, true);
  const sideFill = mix(0.26, false);
  const depth = Math.min(16, Math.max(6, barW * 0.42));
  p.days.forEach((d, i) => {
    const cx = padL + slot * (i + 0.5);
    const title = esc(tooltipTitle(d));
    const detail = esc(tooltipDetail(d));
    const x0 = cx - barW / 2;
    const x1 = cx + barW / 2;
    let cy = base - 3;
    if (d.future || d.total === 0) {
      bars += `<g class="bar-3d is-ghost" style="animation-delay:${Math.min(i * 22, 220)}ms"><rect class="bar-ghost" x="${(x0 + 2).toFixed(2)}" y="${(base - 4).toFixed(2)}" width="${barW.toFixed(2)}" height="4" rx="1"><title>${title}: ${detail}</title></rect><polygon points="${x1.toFixed(2)},${(base - 4).toFixed(2)} ${(x1 + depth).toFixed(2)},${(base - 4 - depth).toFixed(2)} ${(x1 + depth).toFixed(2)},${base.toFixed(2)} ${x1.toFixed(2)},${base.toFixed(2)}" fill="rgba(18, 25, 38, .07)"/></g>`;
    } else {
      const h = Math.max(4, (d.pct / 100) * (base - top));
      const y = base - h;
      cy = y;
      bars += `<g class="bar-3d" style="animation-delay:${Math.min(i * 22, 220)}ms">`
        + `<polygon class="bar-side" points="${x1.toFixed(2)},${y.toFixed(2)} ${(x1 + depth).toFixed(2)},${(y - depth).toFixed(2)} ${(x1 + depth).toFixed(2)},${(base - depth).toFixed(2)} ${x1.toFixed(2)},${base.toFixed(2)}" fill="${sideFill}"/>`
        + `<polygon class="bar-top" points="${x0.toFixed(2)},${y.toFixed(2)} ${(x0 + depth).toFixed(2)},${(y - depth).toFixed(2)} ${(x1 + depth).toFixed(2)},${(y - depth).toFixed(2)} ${x1.toFixed(2)},${y.toFixed(2)}" fill="${topFill}"/>`
        + `<rect class="bar-front" x="${x0.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="1.5" fill="url(#chartBarGrad)"><title>${title}: ${detail}</title></rect>`
        + `<polyline class="bar-edge" points="${x0.toFixed(2)},${y.toFixed(2)} ${x1.toFixed(2)},${y.toFixed(2)} ${(x1 + depth).toFixed(2)},${(y - depth).toFixed(2)}" fill="none"/>`
        + '</g>';
    }
    items.push({ cx, cy, title: tooltipTitle(d), detail: tooltipDetail(d) });
  });
  chartMeta = { W, H, items };
  return `<defs><linearGradient id="chartBarGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accentCss}" stop-opacity=".96"/><stop offset="1" stop-color="${accentCss}" stop-opacity=".62"/></linearGradient></defs>
    ${axisGrid(padL, top, base, W)}${bars}${xLabelsBar(p, padL, slot, base, W)}`;
}

function drawLineSvg(p, W, H, accent, rgb, accentCss) {
  const padL = 40, padR = 14, top = 18, base = H - 30;
  const plotW = W - padL - padR;
  const n = p.days.length;
  const slot = plotW / n;
  const pts = [];
  const yByKey = {};
  p.days.forEach((d, i) => {
    if (d.future || d.total === 0) return;
    const pt = { x: padL + slot * (i + 0.5), y: base - (d.pct / 100) * (base - top), d };
    pts.push(pt);
    yByKey[d.key] = pt.y;
  });
  const lineD = smoothLinePath(pts, top, base);
  const areaD = pts.length > 1
    ? `${lineD} L ${pts[pts.length - 1].x.toFixed(2)} ${base} L ${pts[0].x.toFixed(2)} ${base} Z`
    : '';
  const dotR = pts.length > 20 ? (W < 480 ? 2.6 : 3.3) : 4.2;
  let dots = '';
  const items = p.days.map((d, i) => {
    const cx = padL + slot * (i + 0.5);
    const title = tooltipTitle(d);
    const detail = tooltipDetail(d);
    let cy = base;
    if (Object.prototype.hasOwnProperty.call(yByKey, d.key)) {
      cy = yByKey[d.key];
      const isToday = d.key === p.todayK;
      const r = isToday ? Math.max(dotR, 4.7) : dotR;
      dots += `<circle class="line-dot${isToday ? ' is-hot' : ''}" cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}"><title>${esc(title)}: ${esc(detail)}</title></circle>`;
    }
    return { cx, cy, title, detail };
  });
  chartMeta = { W, H, items };
  return `<defs><linearGradient id="chartAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${accentCss}" stop-opacity=".26"/><stop offset="1" stop-color="${accentCss}" stop-opacity="0"/></linearGradient></defs>
    ${axisGrid(padL, top, base, W)}
    ${areaD ? `<path d="${areaD}" fill="url(#chartAreaGrad)"/>` : ''}
    <path class="line-path" d="${lineD}"/>
    ${dots}
    ${xLabelsBar(p, padL, slot, base, W)}`;
}

function drawHeatmapSvg(p, W, H, accent, rgb) {
  const weekStart = account.settings.weekStart;
  const weekdayOrder = Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7);
  const accentLum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  const onAccent = accentLum > 0.66 ? '#1d2a25' : '#ffffff';
  const padX = 10;
  let svg = '';
  let items = [];

  if (p.period === 'week') {
    const gap = W < 420 ? 5 : 10;
    const cellW = (W - padX * 2 - gap * 6) / 7;
    const cellH = W < 420 ? 170 : 192;
    const cellY = 56;
    const headerY = 38;
    const pctFont = Math.min(25, Math.max(11, cellW * 0.29));
    weekdayOrder.forEach((dow, col) => {
      const x = padX + col * (cellW + gap) + cellW / 2;
      svg += `<text class="axis-text" x="${x.toFixed(2)}" y="${headerY}" text-anchor="middle" style="font-weight:600">${DOW_SHORT[dow]}</text>`;
    });
    p.days.forEach((d, i) => {
      const x = padX + i * (cellW + gap);
      const y = cellY;
      const rx = Math.min(12, cellW * 0.18);
      const ghost = d.future || d.total === 0;
      const alpha = d.pct >= 100 ? 0.96 : d.pct >= 76 ? 0.8 : d.pct >= 51 ? 0.58 : d.pct >= 26 ? 0.38 : d.pct >= 1 ? 0.22 : 0.07;
      const strong = !ghost && d.pct >= 55;
      const textFill = ghost ? 'var(--muted)' : strong ? onAccent : 'var(--ink)';
      const pctFill = ghost ? 'var(--muted)' : strong ? onAccent : (d.pct === 0 ? 'var(--muted)' : 'var(--ink-2)');
      const title = tooltipTitle(d);
      const detail = tooltipDetail(d);
      const cellFill = ghost ? 'none' : rgba(accent, alpha);
      const stroke = ghost ? ` stroke="var(--line-strong)" stroke-dasharray="4 4"` : '';
      svg += `<g class="heat-cell" style="${ghost ? 'opacity:.72' : ''}">`;
      svg += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${cellW.toFixed(2)}" height="${cellH.toFixed(2)}" rx="${rx.toFixed(2)}" fill="${cellFill}"${stroke}><title>${esc(title)}: ${esc(detail)}</title></rect>`;
      svg += `<text x="${(x + 9).toFixed(2)}" y="${(y + 20).toFixed(2)}" style="font-size:11px;font-weight:600" fill="${textFill}">${d.dayNum}</text>`;
      svg += `<text x="${(x + cellW / 2).toFixed(2)}" y="${(y + cellH * 0.6).toFixed(2)}" text-anchor="middle" dominant-baseline="middle" style="font-size:${pctFont.toFixed(1)}px;font-weight:700;letter-spacing:-.02em" fill="${pctFill}">${ghost ? '–' : d.pct + '%'}</text>`;
      svg += '</g>';
      items.push({ cx: x + cellW / 2, cy: y + 8, title, detail });
    });
  } else {
    const gap = W < 420 ? 4 : 6;
    const cellW = (W - padX * 2 - gap * 6) / 7;
    const leading = (p.days[0].weekday - weekStart + 7) % 7;
    const rows = Math.ceil((leading + p.days.length) / 7);
    const gridTop = 25;
    const cellH = (H - gridTop - 10 - gap * (rows - 1)) / rows;
    weekdayOrder.forEach((dow, col) => {
      const x = padX + col * (cellW + gap) + cellW / 2;
      svg += `<text class="axis-text" x="${x.toFixed(2)}" y="14" text-anchor="middle" style="font-weight:600;font-size:10.5px">${DOW_SHORT[dow]}</text>`;
    });
    const pctFont = Math.min(12, Math.max(9, cellW * 0.145));
    p.days.forEach((d, i) => {
      const pos = leading + i;
      const col = pos % 7;
      const row = Math.floor(pos / 7);
      const x = padX + col * (cellW + gap);
      const y = gridTop + row * (cellH + gap);
      const rx = Math.min(11, cellW * 0.17);
      const ghost = d.future || d.total === 0;
      const alpha = d.pct >= 100 ? 0.96 : d.pct >= 76 ? 0.8 : d.pct >= 51 ? 0.58 : d.pct >= 26 ? 0.38 : d.pct >= 1 ? 0.22 : 0.07;
      const strong = !ghost && d.pct >= 55;
      const textFill = ghost ? 'var(--muted)' : strong ? onAccent : 'var(--ink)';
      const pctFill = ghost ? 'var(--muted)' : strong ? onAccent : 'var(--ink-2)';
      const title = tooltipTitle(d);
      const detail = tooltipDetail(d);
      const cellFill = ghost ? 'none' : rgba(accent, alpha);
      const stroke = ghost ? ' stroke="var(--line-strong)" stroke-dasharray="4 4"' : '';
      svg += `<g class="heat-cell" style="${ghost ? 'opacity:.7' : ''}">`;
      svg += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${cellW.toFixed(2)}" height="${cellH.toFixed(2)}" rx="${rx.toFixed(2)}" fill="${cellFill}"${stroke}><title>${esc(title)}: ${esc(detail)}</title></rect>`;
      svg += `<text x="${(x + 7).toFixed(2)}" y="${(y + 15).toFixed(2)}" style="font-size:11px;font-weight:600" fill="${textFill}">${d.dayNum}</text>`;
      if (!ghost) {
        svg += `<text x="${(x + cellW - 7).toFixed(2)}" y="${(y + cellH - 6).toFixed(2)}" text-anchor="end" style="font-size:${pctFont.toFixed(1)}px;font-weight:700" fill="${pctFill}">${d.pct}%</text>`;
      }
      svg += '</g>';
      items.push({ cx: x + cellW / 2, cy: y + cellH / 2, title, detail });
    });
  }
  chartMeta = { W, H, items };
  return svg;
}

function handleChartPointer(event) {
  if (!chartMeta) return;
  const wrap = event.currentTarget.closest('.chart-wrap');
  const svg = event.currentTarget;
  const tip = wrap ? wrap.querySelector('.chart-tooltip') : null;
  if (!wrap || !tip) return;
  const rect = svg.getBoundingClientRect();
  if (!rect.width) return;
  const x = ((event.clientX - rect.left) / rect.width) * chartMeta.W;
  let nearest = null;
  let best = Infinity;
  chartMeta.items.forEach((item) => {
    const dist = Math.abs(item.cx - x);
    if (dist < best) { best = dist; nearest = item; }
  });
  if (!nearest) return;
  const W = chartMeta.W;
  const half = Math.min(112, W * 0.36);
  const left = clamp(nearest.cx, half, W - half);
  const below = nearest.cy < 76;
  const top = below ? nearest.cy + 14 : nearest.cy - 10;
  tip.innerHTML = `<strong>${esc(nearest.title)}</strong><span>${esc(nearest.detail)}</span>`;
  tip.style.left = `${(left / W) * 100}%`;
  tip.style.top = `${(top / chartMeta.H) * 100}%`;
  tip.classList.toggle('is-below', below);
  tip.hidden = false;
}
function hideChartTooltip() {
  const area = $('chartArea');
  if (!area) return;
  const tip = area.querySelector('.chart-tooltip');
  if (tip) tip.hidden = true;
}
