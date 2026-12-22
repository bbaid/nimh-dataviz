/* Chart kit: colour scales, tooltip, card with table view, and five chart forms. */
const mixer = stops => d3.piecewise(d3.interpolateLab, stops);
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark';
const RAMP = {
  div: () => mixer(['#0e3d7e', '#2370cd', '#84b9f3', dark() ? '#383838' : '#efefef', '#f0a08c', '#d8383a', '#7f1020']),
  wet: () => mixer(['#6b3d07', '#b9782a', '#e3c48e', dark() ? '#383838' : '#efefef', '#8fcfc6', '#249186', '#05504a']),
  seq: () => mixer(dark() ? ['#1d2a38', '#1757ac', '#338ced', '#9dc8f7', '#e6f2ff'] : ['#eef5fd', '#b6d5f8', '#6aabf1', '#2370cd', '#0e3d7e', '#071f42']),
  snow: () => mixer(dark() ? ['#242030', '#5a43c0', '#9887ef', '#ece8ff'] : ['#f1effc', '#bdb0f3', '#6a4ce2', '#2f1f7d']),
  heat: () => mixer(['#30237a', '#2f6fc4', '#8fc3ea', '#e8efe4', '#f6d98a', '#ee9440', '#cc3529', '#5f0d22']), // weather-map temperature convention
};
/* scale(): value -> css colour with the ramp and domain attached for legends and raster lookups */
function scale(ramp, lo, hi, o = {}) {
  const f = RAMP[ramp](), g = o.pow || 1, t = v => Math.max(0, Math.min(1, (v - lo) / (hi - lo))) ** g;
  const s = v => Stats.ok(v) ? f(t(v)) : 'transparent';
  s.lo = lo; s.hi = hi; s.f = f; s.t = t; s.g = g; s.lut = () => { const L = new Uint8Array(256 * 3); for (let i = 0; i < 256; i++) { const c = d3.rgb(f(i / 255)); L[i * 3] = c.r; L[i * 3 + 1] = c.g; L[i * 3 + 2] = c.b; } return L; };
  return s;
}
const sym = (ramp, m) => scale(ramp, -m, m);
function legend(s, label, { w = 220, f = x => fmt(x, 0), n = 5 } = {}) {
  const c = h('canvas', { width: 220, height: 1, style: `width:${w}px`, 'aria-hidden': 'true' }), g = c.getContext('2d');
  for (let i = 0; i < 220; i++) { g.fillStyle = s.f(i / 219); g.fillRect(i, 0, 1, 1); }
  if (w < 230 && f(s.hi).length > 4 && s.lo < 0) n = 3; const v = d3.range(n).map(i => s.lo + (s.hi - s.lo) * (i / (n - 1)) ** (1 / s.g));
  return h('div.scale', h('span', label), c, h('div', v.map(x => h('span', f(x)))));
}

const Tip = {
  show(e, head, rows = [], foot) {
    const t = $('#tip'); t.replaceChildren(h('div.h', head), ...rows.map(r => h('div.r', r.c ? h('i', { style: 'background:' + r.c }) : null, h('b', r.v), h('span', r.k || ''))), ...(foot ? [h('div.h', foot)] : []));
    t.hidden = false; const b = t.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    t.style.left = Math.max(6, x + 16 + b.width > innerWidth ? x - b.width - 14 : x + 16) + 'px'; t.style.top = Math.max(6, Math.min(innerHeight - b.height - 6, y + 14)) + 'px';
  },
  hide() { $('#tip').hidden = true; },
};
const seg = (label, opts, val, on) => {
  const b = h('div.seg', { role: 'group', 'aria-label': label }, opts.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === val), onclick: e => { b.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); on(k); } }, t)));
  return b;
};
const field = (label, el) => h('label', label, el);
const fieldset = (label, el) => h('div.fld', h('span', label), el);
const pick = (id, opts, val, on) => h('select', { id, onchange: e => on(e.target.value) }, opts.map(o => Array.isArray(o) ? h('option', { value: o[0], selected: String(o[0]) === String(val) }, o[1]) : h('optgroup', { label: o.label }, o.items.map(i => h('option', { value: i[0], selected: String(i[0]) === String(val) }, i[1])))));

function table(cols, rows, { onrow, sort, max = 400 } = {}) {
  const tb = h('tbody'), box = h('div.tbl', { tabindex: 0 }); let key = sort ?? null, dir = -1;
  const draw = () => {
    const r = key == null ? rows : [...rows].sort((a, b) => { const x = a[key], y = b[key]; const nx = x == null || x !== x, ny = y == null || y !== y; if (nx || ny) return nx - ny; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
    tb.replaceChildren(...r.slice(0, max).map(x => h('tr' + (onrow ? '.go' : ''), { onclick: onrow && (() => onrow(x)), onkeydown: onrow && (e => e.key === 'Enter' && onrow(x)), tabindex: onrow ? 0 : null }, cols.map((c, i) => h('td' + (c.l ? '.l' : ''), c.f ? c.f(x[i], x) : typeof x[i] === 'number' ? fmt(x[i], c.d ?? 1) : x[i] ?? '')))));
  };
  const ths = cols.map((c, i) => h('th' + (c.l ? '.l' : ''), { scope: 'col', 'data-sort': true, tabindex: 0, onkeydown: e => e.key === 'Enter' && e.currentTarget.click(), onclick: e => { dir = key === i ? -dir : c.l ? 1 : -1; key = i; ths.forEach(t => t.removeAttribute('aria-sort')); e.currentTarget.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending'); draw(); } }, c.t));
  draw(); box.append(h('table', h('thead', h('tr', ths)), tb)); return box;
}
const csv = (cols, rows) => [cols.map(c => c.t), ...rows].map(r => r.map(x => { const s = x == null || x !== x ? '' : typeof x === 'number' ? String(+x.toFixed(4)) : String(x); return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s; }).join(',')).join('\n');

/* card(): title, subtitle, a chart that redraws at its own width, and the same numbers as a table */
const live = new Set();
const ro = new ResizeObserver(es => { for (const e of es) { const c = e.target._card; if (c && Math.abs(c.w - e.contentRect.width) > 2 && e.contentRect.width > 40) { c.w = e.contentRect.width; requestAnimationFrame(c.paint); } } });
function card(size, title, sub, draw, tab, foot) {
  const plot = h('div.plot'), T = h('h3', title), S = h('p.sub', sub || ''), F = h('div.foots', foot || null), el = h(`section.card.s${size}`, T, S, plot, F); let shown = false;
  const c = { el, w: 0, plot, title: t => T.textContent = t, sub: t => S.textContent = t, foot: (...x) => { F.replaceChildren(...x, ...(tab ? [btn, cp] : [])); },
    paint() { if (!c.w) return; if (shown) { const t = tab(); plot.replaceChildren(table(t.cols, t.rows)); return; } plot.replaceChildren(); draw(plot, c.w, c); }, redraw: () => c.paint() };
  const btn = h('button.link', { type: 'button', 'aria-pressed': 'false', onclick: () => { shown = !shown; btn.textContent = shown ? 'Show chart' : 'Show table'; btn.setAttribute('aria-pressed', String(shown)); c.paint(); } }, 'Show table');
  const cp = h('button.link', { type: 'button', onclick: async () => { const t = tab(); try { await navigator.clipboard.writeText(csv(t.cols, t.rows)); cp.textContent = 'Copied'; } catch { cp.textContent = 'Copy was blocked'; } setTimeout(() => cp.textContent = 'Copy CSV', 1600); } }, 'Copy CSV');
  if (tab) F.append(btn, cp);
  plot._card = c; ro.observe(plot); live.add(c); return c;
}
const clearCards = () => { live.forEach(c => ro.unobserve(c.plot)); live.clear(); };

function frame(el, w, H, m) {
  const svg = d3.select(el).append('svg').attr('width', w).attr('height', H).attr('role', 'img');
  return { svg, g: svg.append('g').attr('transform', `translate(${m.l},${m.t})`), W: w - m.l - m.r, H: H - m.t - m.b };
}
const axY = (f, y, { n = Math.max(2, Math.min(6, Math.round(f.H / 42))), fm = x => fmt(x, 0), at = 0 } = {}) => f.g.append('g').attr('transform', `translate(${at},0)`).call(d3.axisLeft(y).ticks(n).tickFormat(fm).tickSize(-f.W)).call(a => a.selectAll('.tick text').attr('x', -8));
const fitN = (f, x) => { let n = Math.max(2, f.W / 80); while (n > 1 && x.ticks && x.ticks(n).length > f.W / 52) n -= .5; return n; };
const axX = (f, x, { n, fm, vals } = {}) => f.g.append('g').attr('transform', `translate(0,${f.H})`).call(d3.axisBottom(x).ticks(n ?? fitN(f, x)).tickFormat(fm).tickSize(5).tickValues(vals ?? null)).call(a => a.selectAll('.tick line').attr('stroke', 'var(--axis)'));
const swatches = (el, items, box) => el.append(h('div.legend', items.map(([n, c]) => h('span', h(box ? 'i.box' : 'i', { style: `background:${c}` }), n))));
const unitOf = (f, t) => f.g.append('text').attr('x', -f.g.node().transform.baseVal[0].matrix.e).attr('y', -10).text(t);

/* lines: series [{name,color,y:[],width,dash,area,dots}] over a shared x array (numbers or dates) */
function lines(el, w, o) {
  const m = { t: 24, r: o.right ?? 16, b: 26, l: o.left ?? 44 }, f = frame(el, w, o.h || 280, m), X = o.x, date = X[0] instanceof Date;
  const x = (date ? d3.scaleUtc() : d3.scaleLinear()).domain(o.xd || [X[0], X[X.length - 1]]).range([0, f.W]);
  const all = o.series.flatMap(s => Array.from(s.y)).concat(o.band ? [...o.band.lo, ...o.band.hi] : [], o.include || [], (o.refs || []).map(r => r.y));
  let [lo, hi] = Stats.extent(all); if (o.min != null) lo = o.min; if (hi === lo) hi = lo + 1; const y = d3.scaleLinear().domain(o.yd || [lo, hi]).range([f.H, 0]); if (!o.yd) y.nice(8);
  axY(f, y, { fm: o.yf }); axX(f, x, { fm: o.xf || (date ? d3.utcFormat(X[X.length - 1] - X[0] > 700 * DAY ? '%Y' : '%-d %b') : d3.format('d')), vals: o.xt }); if (o.unit) unitOf(f, o.unit);
  if (o.under) o.under(f, x, y);
  if (o.band) f.g.append('path').attr('d', d3.area().defined((_, i) => Stats.ok(o.band.lo[i])).x((_, i) => x(X[i])).y0((_, i) => y(o.band.lo[i])).y1((_, i) => y(o.band.hi[i]))(X)).attr('fill', o.band.color || 'var(--mute)').attr('opacity', .28);
  for (const r of o.refs || []) { f.g.append('line').attr('x2', f.W).attr('y1', y(r.y)).attr('y2', y(r.y)).attr('stroke', 'var(--ink2)').attr('stroke-width', 1.5).attr('stroke-dasharray', '6 4'); f.g.append('text').attr('x', f.W).attr('text-anchor', 'end').attr('y', y(r.y) + (r.dy ?? -6)).text(r.name); }
  for (const s of o.series) {
    const def = i => Stats.ok(s.y[i]);
    if (s.area) f.g.append('path').attr('d', d3.area().defined((_, i) => def(i)).x((_, i) => x(X[i])).y0(y(Math.max(0, y.domain()[0]))).y1((_, i) => y(s.y[i]))(X)).attr('fill', s.color).attr('opacity', .14);
    f.g.append('path').attr('d', d3.line().defined((_, i) => def(i)).x((_, i) => x(X[i])).y((_, i) => y(s.y[i]))(X)).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', s.width ?? 2).attr('stroke-dasharray', s.dash || null).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('opacity', s.op ?? 1);
    if (s.dots) f.g.append('g').selectAll('circle').data(d3.range(X.length).filter(def)).join('circle').attr('cx', i => x(X[i])).attr('cy', i => y(s.y[i])).attr('r', s.dots === true ? 3 : s.dots).attr('fill', i => s.dotc ? s.dotc(i) : s.color);
  }
  if (o.over) o.over(f, x, y);
  const cur = f.g.append('line').attr('y2', f.H).attr('stroke', 'var(--axis)').attr('visibility', 'hidden'), cd = o.series.filter(s => !s.quiet).map(s => f.g.append('circle').attr('r', 4.5).attr('fill', s.color).attr('stroke', 'var(--bg)').attr('stroke-width', 2).attr('visibility', 'hidden'));
  const bis = d3.bisector(d => d).center, vis = o.series.filter(s => !s.quiet); let at = X.length - 1;
  const go = (i, e) => { at = i; cur.attr('x1', x(X[i])).attr('x2', x(X[i])).attr('visibility', null); vis.forEach((s, k) => cd[k].attr('visibility', Stats.ok(s.y[i]) ? null : 'hidden').attr('cx', x(X[i])).attr('cy', y(s.y[i]) || 0)); Tip.show(e, (o.head || (v => date ? dfmt(v) : String(v)))(X[i], i), vis.filter(s => Stats.ok(s.y[i])).map(s => ({ c: s.color, v: (o.vf || (v => fmt(v, 1, o.unit)))(s.y[i], i), k: s.name })), o.tail && o.tail(i)); };
  const off = () => { Tip.hide(); cur.attr('visibility', 'hidden'); cd.forEach(c => c.attr('visibility', 'hidden')); };
  f.g.append('rect').attr('width', Math.max(0, f.W)).attr('height', f.H).attr('fill', 'transparent').attr('tabindex', 0).attr('aria-label', 'Chart, use arrow keys to read values').on('pointermove pointerdown', e => go(bis(X, x.invert(d3.pointer(e)[0])), e)).on('pointerleave blur', off)
    .on('keydown', function (e) { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); at = Math.max(0, Math.min(X.length - 1, at + d)); const b = this.getBoundingClientRect(); go(at, { clientX: b.left + x(X[at]), clientY: b.top + 20 }); }).on('click', e => o.click && o.click(bis(X, x.invert(d3.pointer(e)[0]))));
  if (o.series.filter(s => !s.quiet || s.legend).length > 1 && o.legend !== false) swatches(el, o.series.filter(s => !s.quiet || s.legend).map(s => [s.name, s.color]));
  return { f, x, y };
}
/* vertical bars: labels[], y[], colour by index; whiskers optional */
function bars(el, w, o) {
  const f = frame(el, w, o.h || 240, { t: 24, r: 10, b: 28, l: o.left ?? 44 }), n = o.y.length, x = d3.scaleBand().domain(d3.range(n)).range([0, f.W]).paddingInner(Math.min(.3, 2 / (f.W / n) + .08)).paddingOuter(.1);
  const lo = Math.min(0, ...Stats.extent([...o.y, ...(o.lo || [])])), hi = Math.max(0, ...Stats.extent([...o.y, ...(o.hi || []), ...(o.include || [])])), y = d3.scaleLinear().domain(o.yd || [lo, hi || 1]).nice(5).range([f.H, 0]);
  axY(f, y, { fm: o.yf }); if (o.unit) unitOf(f, o.unit); const bw = Math.min(o.maxw ?? 24, x.bandwidth()), off = (x.bandwidth() - bw) / 2;
  const step = Math.ceil(n * (o.lw ?? 34) / f.W); f.g.append('g').selectAll('text').data(o.labels).join('text').attr('x', (_, i) => x(i) + x.bandwidth() / 2).attr('y', f.H + 18).attr('text-anchor', 'middle').text((d, i) => (o.lab ? o.lab(d, i) : i % step === 0) ? d : '');
  const rb = (X, v) => { const a = y(0), b = y(v), H = Math.abs(a - b), r = Math.min(4, bw / 2, H), up = b < a; return `M${X},${a}V${b + (up ? r : -r)}Q${X},${b} ${X + r},${b}H${X + bw - r}Q${X + bw},${b} ${X + bw},${b + (up ? r : -r)}V${a}Z`; };
  const c = i => typeof o.color === 'function' ? o.color(i) : o.color || 'var(--c1)';
  f.g.append('g').selectAll('path').data(d3.range(n).filter(i => Stats.ok(o.y[i]) && o.y[i] !== 0)).join('path').attr('d', i => rb(x(i) + off, o.y[i])).attr('fill', c).attr('opacity', i => o.op ? o.op(i) : 1);
  if (o.lo) f.g.append('g').selectAll('path').data(d3.range(n).filter(i => Stats.ok(o.lo[i]))).join('path').attr('d', i => `M${x(i) + x.bandwidth() / 2},${y(o.lo[i])}V${y(o.hi[i])}`).attr('stroke', 'var(--ink)').attr('stroke-width', 1.2);
  f.g.append('line').attr('x2', f.W).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--axis)');
  if (o.over) o.over(f, x, y);
  f.g.append('g').selectAll('rect').data(d3.range(n)).join('rect').attr('x', i => x(i) - 1).attr('width', x.bandwidth() + 2).attr('height', f.H).attr('fill', 'transparent').attr('tabindex', n < 40 ? 0 : null).on('pointermove focus', function (e, i) { const b = this.getBoundingClientRect(); Tip.show(e.clientX ? e : { clientX: b.left, clientY: b.top }, o.head ? o.head(i) : o.labels[i], o.rows ? o.rows(i) : [{ c: c(i), v: fmt(o.y[i], o.d ?? 1, o.unit), k: '' }]); }).on('pointerleave blur', Tip.hide).on('click', (_, i) => o.click && o.click(i)).style('cursor', o.click ? 'pointer' : null);
  return { f, x, y };
}
/* heat: rows × cols cells painted on canvas, with axes and hover */
function heat(el, w, o) {
  const m = { t: 6, r: 6, b: 24, l: o.left ?? 44 }, W = w - m.l - m.r, cw = W / o.cols, ch = o.ch || Math.max(12, Math.min(26, cw)), H = ch * o.rows, dpr = Math.min(2, devicePixelRatio || 1), box = h('div', { style: `position:relative;height:${H + m.t + m.b}px` });
  const c = h('canvas', { width: Math.round(w * dpr), height: Math.round((H + m.t + m.b) * dpr), style: `width:${w}px;height:${H + m.t + m.b}px`, tabindex: 0, role: 'img', 'aria-label': o.aria || 'Heat map; arrow keys read cells' }), g = c.getContext('2d'); g.scale(dpr, dpr); box.append(c); el.append(box);
  const gx = o.gap ?? (cw > 7 ? 1 : 0), gy = ch > 7 ? 1 : 0;
  for (let r = 0; r < o.rows; r++) for (let k = 0; k < o.cols; k++) { const v = o.v(r, k); if (v == null) continue; g.fillStyle = Stats.ok(v) ? o.color(v, r, k) : ink(o.na || '--sunk'); g.fillRect(m.l + k * cw, m.t + r * ch, Math.max(cw - gx, gx ? .5 : cw + .4), ch - gy); }
  if (o.mark) for (let r = 0; r < o.rows; r++) for (let k = 0; k < o.cols; k++) if (o.mark(r, k)) { g.fillStyle = ink('--ink'); g.beginPath(); g.arc(m.l + (k + .5) * cw - gx / 2, m.t + (r + .5) * ch - gy / 2, Math.min(2.4, ch / 5), 0, 7); g.fill(); }
  g.fillStyle = ink('--ink2'); g.font = `13px ${cssv('--cond')}`; g.textBaseline = 'middle'; g.textAlign = 'right';
  let ly = -99; for (let r = 0; r < o.rows; r++) { const t = o.rl(r), Y = m.t + (r + .5) * ch; if (t && Y - ly >= 12.5) { g.fillText(t, m.l - 7, Y); ly = Y; } }
  g.textAlign = 'center'; let last = -99; for (let k = 0; k < o.cols; k++) { const t = o.cl(k); if (!t) continue; const X = m.l + (k + .5) * cw, tw = g.measureText(t).width; if (X - tw / 2 < last + 8 || X + tw / 2 > w + 2) continue; g.fillText(t, X, m.t + H + 13); last = X + tw / 2; }
  const ring = h('div', { style: 'position:absolute;pointer-events:none;border:2px solid var(--ink);border-radius:2px', hidden: true }); box.append(ring); let R = 0, K = 0;
  const go = (r, k, e) => { R = r; K = k; const v = o.v(r, k); if (v == null) return off(); ring.hidden = false; ring.style.cssText += `;left:${m.l + k * cw - 2}px;top:${m.t + r * ch - 2}px;width:${Math.max(cw, 3) + 3}px;height:${ch + 3}px`; o.tip(r, k, v, e); }, off = () => { ring.hidden = true; Tip.hide(); };
  const cell = e => { const b = c.getBoundingClientRect(), k = Math.floor((e.clientX - b.left - m.l) / cw), r = Math.floor((e.clientY - b.top - m.t) / ch); return r >= 0 && r < o.rows && k >= 0 && k < o.cols ? [r, k] : null; };
  c.addEventListener('pointermove', e => { const p = cell(e); p ? go(...p, e) : off(); }); c.addEventListener('pointerleave', off); c.addEventListener('blur', off);
  c.addEventListener('click', e => { const p = cell(e); if (p && o.click) o.click(...p); }); if (o.click) c.style.cursor = 'pointer';
  c.addEventListener('keydown', e => { const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; if (e.key === 'Enter' && o.click) return o.click(R, K); if (!d) return; e.preventDefault(); const r = Math.max(0, Math.min(o.rows - 1, R + d[0])), k = Math.max(0, Math.min(o.cols - 1, K + d[1])), b = c.getBoundingClientRect(); go(r, k, { clientX: b.left + m.l + k * cw, clientY: b.top + m.t + r * ch }); });
}
/* scatter with nearest-point hover: pts [{x,y,name,c,r,hollow}] */
function dots(el, w, o) {
  const f = frame(el, w, o.h || 300, { t: 24, r: o.right ?? 18, b: 44, l: o.left ?? 48 }), P = o.pts.filter(p => Stats.ok(p.x) && Stats.ok(p.y));
  const x = (o.logx ? d3.scaleLog() : d3.scaleLinear()).domain(o.xd || Stats.extent(P.map(p => p.x))).range([0, f.W]), y = (o.logy ? d3.scaleLog() : d3.scaleLinear()).domain(o.yd || Stats.extent(P.map(p => p.y).concat(o.include || []))).range([f.H, 0]); if (!o.xd) x.nice(); if (!o.yd) y.nice(8);
  axY(f, y, { fm: o.yf }); axX(f, x, { fm: o.xf || (v => fmt(v, 0)), n: o.logx ? 4 : undefined }); unitOf(f, o.yn || ''); f.g.append('text').attr('x', f.W).attr('y', f.H + 38).attr('text-anchor', 'end').text(o.xn || '');
  if (o.under) o.under(f, x, y);
  f.g.append('g').selectAll('circle').data(P).join('circle').attr('cx', p => x(p.x)).attr('cy', p => y(p.y)).attr('r', p => p.r || 5).attr('fill', p => p.hollow ? 'var(--bg)' : p.c || 'var(--c1)').attr('stroke', p => p.hollow ? p.c || 'var(--c1)' : 'var(--bg)').attr('stroke-width', p => p.hollow ? 2 : 1.5).attr('opacity', p => p.op ?? 1);
  const placed = []; for (const p of P.filter(p => p.label)) { const X = x(p.x), Y = y(p.y), tw = p.name.length * 6.2, end = X + tw + 10 > f.W + 14; const b = [end ? X - tw - 9 : X + 9, Y - 8, tw, 16]; if (placed.some(q => b[0] < q[0] + q[2] && q[0] < b[0] + b[2] && b[1] < q[1] + 16 && q[1] < b[1] + 16)) continue; placed.push(b); f.g.append('text').attr('x', end ? X - 9 : X + 9).attr('y', Y + 4).attr('text-anchor', end ? 'end' : 'start').text(p.name); }
  const hi = f.g.append('circle').attr('r', 8).attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-width', 2).attr('visibility', 'hidden');
  if (P.length) { const D = d3.Delaunay.from(P, p => x(p.x), p => y(p.y)); const near = e => { const [a, b] = d3.pointer(e, f.g.node()); const p = P[D.find(a, b)]; return Math.hypot(x(p.x) - a, y(p.y) - b) < 46 ? p : null; };
    f.g.append('rect').attr('width', f.W).attr('height', f.H).attr('fill', 'transparent').on('pointermove', e => { const p = near(e); if (!p) { hi.attr('visibility', 'hidden'); return Tip.hide(); } hi.attr('visibility', null).attr('cx', x(p.x)).attr('cy', y(p.y)); Tip.show(e, p.name, o.rows(p)); }).on('pointerleave', () => { hi.attr('visibility', 'hidden'); Tip.hide(); }).on('click', e => { const p = near(e); p && o.click && o.click(p); }).style('cursor', o.click ? 'pointer' : null); }
  return { f, x, y };
}
/* horizontal ranking as HTML rows */
function rank(el, items, o = {}) {
  const max = o.max || Math.max(...items.map(i => Math.abs(i.v)));
  el.append(h('div', { style: `display:grid;grid-template-columns:minmax(0,${o.name || '11em'}) minmax(0,1fr) auto;gap:5px 10px;align-items:center;font-size:14.5px` }, items.flatMap(i => [
    i.go ? h('a', { href: i.go, style: 'overflow-wrap:anywhere' }, i.k) : h('span', { style: 'overflow-wrap:anywhere' }, i.k),
    h('span', { style: 'height:14px;display:block' }, h('span', { style: `display:block;height:100%;width:${Math.max(.6, 100 * Math.min(1, Math.abs(i.v) / max))}%;background:${i.c || 'var(--c1)'};border-radius:0 4px 4px 0` })),
    h('span', { style: 'font-variant-numeric:tabular-nums;text-align:right' }, i.t ?? fmt(i.v, o.d ?? 0, o.unit))])));
}
