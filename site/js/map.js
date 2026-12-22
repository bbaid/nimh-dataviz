/* Relief map of Bulgaria: interpolated surface, isolines, rivers, station marks, zoom, hover, time control. */
const Geo = {
  my: la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) * 180 / Math.PI,
  init() {
    if (this.G) return; const G = this.G = NIMH.geo; this.y0 = this.my(G.b[1]); this.y1 = this.my(G.b[3]); this.k = G.w / (G.b[2] - G.b[0]);
    const cells = []; for (let i = 0; i < G.z.length; i++) if (G.z[i] >= 0) cells.push(i); this.cells = Int32Array.from(cells); this.memo = new Map();
    const path = rings => { const p = new Path2D(); for (const r of rings) { r.forEach((c, i) => { const [x, y] = this.xy(c[0], c[1]); i ? p.lineTo(x, y) : p.moveTo(x, y); }); p.closePath(); } return p; };
    this.pbg = path(G.bg); this.pland = path(G.land);
    this.rivers = G.reach.map(([a, q, g, l]) => { const p = new Path2D(); l.forEach((c, i) => { const [x, y] = this.xy(c[0], c[1]); i ? p.lineTo(x, y) : p.moveTo(x, y); }); return { a, q, g, p, w: Math.min(4.2, .45 + Math.sqrt(a) / 34) }; });
    this.relief = new Image(); this.ready = new Promise(r => { this.relief.onload = this.relief.onerror = r; }); this.relief.src = 'img/relief.webp';
  },
  xy(lo, la) { return [(lo - this.G.b[0]) * this.k, (this.y1 - this.my(la)) * this.G.h / (this.y1 - this.y0)]; },
  /* k-nearest inverse-distance weights for every grid cell; cached per station set */
  weights(key, pts, k = 8, pow = 2, soft = 9) {
    const id = key + k + pow; if (this.memo.has(id)) return this.memo.get(id); const G = this.G, n = this.cells.length, ix = new Uint8Array(n * k), w = new Float32Array(n * k), sx = G.w / G.gw, km = 111.32 * .735 / this.k;
    const P = pts.map(p => this.xy(p.lon, p.lat)); k = Math.min(k, P.length);
    for (let c = 0; c < n; c++) { const x = (this.cells[c] % G.gw + .5) * sx, y = (Math.floor(this.cells[c] / G.gw) + .5) * sx, d = P.map((p, i) => [(p[0] - x) ** 2 + (p[1] - y) ** 2, i]).sort((a, b) => a[0] - b[0]); for (let j = 0; j < k; j++) { ix[c * k + j] = d[j][1]; w[c * k + j] = 1 / (d[j][0] * km * km + soft * soft) ** (pow / 2); } }
    const r = { ix, w, k }; this.memo.set(id, r); return r;
  },
  /* surface(): station values -> grid. 'lapse' removes a linear height gradient first and restores it on the terrain. */
  surface(key, pts, val, mode) {
    const wide = mode === 'smooth', W = this.weights(key, pts, wide ? 14 : 8, wide ? 1.6 : 2, wide ? 45 : 9), n = this.cells.length, out = new Float32Array(this.G.z.length).fill(NaN); let a = 0, b = 0;
    if (mode === 'lapse') { const f = Stats.ols(pts.map(p => p.elev), Array.from(val)); if (f.n > 6 && Math.abs(f.r) > .25) { b = Math.max(-.0105, Math.min(.006, f.b)); a = 0; } }
    const r = Float32Array.from(val, (v, i) => v - a - b * (pts[i].elev || 0));
    for (let c = 0; c < n; c++) { let s = 0, t = 0; for (let j = c * W.k, e = j + W.k; j < e; j++) { const v = r[W.ix[j]]; if (v === v) { s += W.w[j]; t += W.w[j] * v; } } if (s) out[this.cells[c]] = t / s + b * this.G.z[this.cells[c]]; }
    return out;
  },
};
/*  layer: { key, pts:[{lon,lat,elev,name}], val(t)->array, col, mode:'lapse'|'idw'|'smooth'|null, f(v)->text, name, label?, iso?, arrows?(t), rivers?(t) , r? } */
class ReliefMap {
  constructor(o = {}) {
    this.o = o; this.t = 0; this.surf = o.surf ?? true; this.z = d3.zoomIdentity; this.stamp = h('div.stamp'); this.leg = h('div'); this.cv = h('canvas', { role: 'img', 'aria-label': 'Relief map of Bulgaria with station values' });
    const b = (t, l, f) => h('button', { type: 'button', 'aria-label': l, title: l, onclick: f }, t);
    this.el = h('div.map', this.cv, this.stamp, o.zoom === false ? null : h('div.zoom', b('+', 'Zoom in', () => this.zoom.scaleBy(d3.select(this.cv).transition().duration(220), 1.6)), b('−', 'Zoom out', () => this.zoom.scaleBy(d3.select(this.cv).transition().duration(220), 1 / 1.6))), this.leg);
    this.off = document.createElement('canvas'); this.ob = new ResizeObserver(() => { const w = this.el.clientWidth; if (w && w !== this.w) { this.w = w; requestAnimationFrame(() => { this.size(); this.paint(); }); } }); this.ob.observe(this.el);
    this.cv.addEventListener('pointermove', e => this.hover(e)); this.cv.addEventListener('pointerleave', () => { this.hot = null; this.paint(); Tip.hide(); }); this.cv.addEventListener('click', e => { const p = this.near(e); if (p != null && this.o.click) this.o.click(this.L.pts[p], p); });
    if (o.zoom !== false) { this.zoom = d3.zoom().scaleExtent([1, 7]).filter(e => e.type === 'wheel' ? e.ctrlKey || e.metaKey : e.type === 'touchstart' ? e.touches.length > 1 || this.z.k > 1 : !e.button).on('zoom', e => { this.z = e.transform; this.cv.style.touchAction = this.z.k > 1 ? 'none' : 'pan-y'; this.paint(); }); d3.select(this.cv).call(this.zoom).on('dblclick.zoom', null); }
  }
  size() { const G = Geo.G; this.crop = this.o.crop || [36, 14, 1420, 928]; this.s = this.w / this.crop[2]; this.h = Math.round(this.crop[3] * this.s); this.dpr = Math.min(2, devicePixelRatio || 1); this.cv.width = this.w * this.dpr; this.cv.height = this.h * this.dpr; this.cv.style.height = this.h + 'px'; this.zoom?.translateExtent([[0, 0], [this.w, this.h]]).extent([[0, 0], [this.w, this.h]]); Geo.ready.then(() => this.paint()); }
  layer(L, keep) { this.L = L; this.t = keep ? Math.min(this.t, L.n - 1) : L.n - 1; if (keep !== 'legend') this.leg.replaceChildren(legend(L.col, L.legend || L.name, { f: L.lf, w: Math.min(200, (this.w || 400) / 2.4) })); this.go(this.t); }
  go(t) { this.t = t; const L = this.L; this.vals = L.val(t); this.grid = this.surf && L.mode ? Geo.surface(L.key, L.pts, this.vals, L.mode) : null; if (this.grid) this.raster(); this.paint(); }
  raster() { const G = Geo.G, c = this.off, L = this.L.col; c.width = G.gw; c.height = G.gh; const g = c.getContext('2d'), im = g.createImageData(G.gw, G.gh), lut = L.lut(); for (const i of Geo.cells) { const v = this.grid[i]; if (v !== v) continue; const k = Math.round(L.t(v) * 255) * 3; im.data[i * 4] = lut[k]; im.data[i * 4 + 1] = lut[k + 1]; im.data[i * 4 + 2] = lut[k + 2]; im.data[i * 4 + 3] = 255; }
    /* bleed one cell outwards so the clipped border has no gaps */
    for (let p = 0; p < 2; p++) { const src = im.data.slice(); for (let y = 1; y < G.gh - 1; y++) for (let x = 1; x < G.gw - 1; x++) { const i = (y * G.gw + x) * 4; if (src[i + 3]) continue; for (const d of [-4, 4, -G.gw * 4, G.gw * 4]) if (src[i + d + 3]) { im.data.set(src.subarray(i + d, i + d + 4), i); break; } } } g.putImageData(im, 0, 0); }
  pos(p) { const [x, y] = Geo.xy(p.lon, p.lat); return this.z.apply([(x - this.crop[0]) * this.s, (y - this.crop[1]) * this.s]); }
  near(e) { if (!this.L) return null; const b = this.cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = 26, k = null; this.L.pts.forEach((p, i) => { if (!Stats.ok(this.vals[i]) && !this.L.empty) return; const [a, c] = this.pos(p), d = Math.hypot(a - x, c - y); if (d < best) { best = d; k = i; } }); return k; }
  hover(e) {
    const k = this.near(e), L = this.L; if (!L) return; if (k !== this.hot) { this.hot = k; this.paint(); } this.cv.style.cursor = k != null && this.o.click ? 'pointer' : '';
    if (k != null) { const p = L.pts[k]; return Tip.show(e, p.name, [{ v: L.f(this.vals[k]), k: L.name }, ...(L.extra ? L.extra(k, this.t) : [])], p.elev != null ? `${fmt(p.elev, 0)} m above sea level` : ''); }
    if (!this.grid) return Tip.hide(); const b = this.cv.getBoundingClientRect(), [x, y] = this.z.invert([e.clientX - b.left, e.clientY - b.top]), G = Geo.G, gx = Math.floor((x / this.s + this.crop[0]) / G.w * G.gw), gy = Math.floor((y / this.s + this.crop[1]) / G.h * G.gh), i = gy * G.gw + gx, v = this.grid[i];
    Stats.ok(v) ? Tip.show(e, `Between stations, ${fmt(G.z[i], 0)} m`, [{ v: '≈ ' + L.f(v), k: L.name }]) : Tip.hide();
  }
  paint() { if (this.w && !this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }
  draw() {
    const L = this.L, g = this.cv.getContext('2d'), G = Geo.G, s = this.s, D = this.dpr; g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, this.w, this.h); g.save(); g.translate(this.z.x, this.z.y); g.scale(this.z.k * s, this.z.k * s); g.translate(-this.crop[0], -this.crop[1]);
    const px = 1 / (s * this.z.k); g.fillStyle = ink('--sea'); g.fillRect(-200, -200, G.w + 400, G.h + 400); g.fillStyle = ink('--abroad'); g.fill(Geo.pland); g.globalAlpha = .4; if (Geo.relief.naturalWidth) g.drawImage(Geo.relief, 0, 0, G.w, G.h); g.globalAlpha = 1;
    g.save(); g.clip(Geo.pbg); g.fillStyle = ink('--land'); g.fillRect(0, 0, G.w, G.h); if (this.grid) { g.imageSmoothingEnabled = true; g.drawImage(this.off, 0, 0, G.w, G.h); } if (Geo.relief.naturalWidth) g.drawImage(Geo.relief, 0, 0, G.w, G.h); g.restore();
    const rv = L?.rivers && L.rivers(this.t); g.lineCap = g.lineJoin = 'round';
    for (const r of Geo.rivers) { if (!rv && r.a < 900 / Math.sqrt(this.z.k)) continue; const c = rv ? rv(r) : null; g.strokeStyle = c || (rv ? ink('--mute') : dark() ? '#6f93a855' : '#2c5a7855'); g.lineWidth = (rv ? r.w * (c ? 1.7 : .7) : r.w * .6) * Math.max(px, .55 / Math.sqrt(this.z.k)); g.stroke(r.p); }
    if (L?.iso && this.grid) { const [lo, hi] = Stats.extent(this.vals), th = d3.range(Math.ceil(lo / L.iso) * L.iso, hi, L.iso), filled = Float64Array.from(this.grid, v => v === v ? v : -1e4), K = G.w / G.gw; g.save(); g.clip(Geo.pbg); g.strokeStyle = ink('--ink'); g.lineWidth = 1.1 * px; for (const c of d3.contours().size([G.gw, G.gh]).thresholds(th)(filled)) { g.beginPath(); d3.geoPath(d3.geoTransform({ point(x, y) { this.stream.point(x * K, y * K); } }), g)(c); g.stroke(); } g.restore(); }
    g.strokeStyle = ink('--ink'); g.globalAlpha = .75; g.lineWidth = 1.2 * px; g.stroke(Geo.pbg); g.globalAlpha = 1; g.restore();
    if (!L) return; const R = L.r || (L.pts.length > 60 ? 4 : 5.5) * Math.min(1.5, .8 + this.w / 2600 + (this.z.k - 1) * .12), used = [], lab = [];
    const order = d3.range(L.pts.length).sort((a, b) => (Math.abs(this.vals[a]) || 0) - (Math.abs(this.vals[b]) || 0));
    const wind = L.arrows && L.arrows(this.t);
    for (const i of order) { const v = this.vals[i], p = L.pts[i]; if (!Stats.ok(v)) { if (L.empty) { const [x, y] = this.pos(p); g.strokeStyle = ink('--mute'); g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, R * .7, 0, 7); g.stroke(); } continue; } const [x, y] = this.pos(p); if (x < -9 || y < -9 || x > this.w + 9 || y > this.h + 9) continue;
      if (wind) this.barb(g, x, y, wind.dd[i], wind.ff[i]); g.beginPath(); g.arc(x, y, R, 0, 7); g.fillStyle = L.col(v); g.fill(); g.lineWidth = 1.6; g.strokeStyle = i === this.hot || i === this.sel ? ink('--red') : dark() ? '#000c' : '#fff'; g.stroke(); g.lineWidth = .8; g.strokeStyle = ink('--ink'); g.beginPath(); g.arc(x, y, R + 1.1, 0, 7); g.stroke(); if (i === this.sel) { g.lineWidth = 2.4; g.strokeStyle = ink('--red'); g.beginPath(); g.arc(x, y, R + 3.4, 0, 7); g.stroke(); } lab.unshift([i, x, y]); }
    if (L.label !== false) { g.font = `600 ${this.w < 520 ? 12 : 13.5}px ${cssv('--cond')}`; g.textBaseline = 'middle'; g.lineJoin = 'round'; const named = L.pts.length <= 40 && this.w > 760; let n = 0; for (const [i, x, y] of lab) { if (n >= (L.maxlab ?? 60) * this.z.k) break; const v = this.vals[i]; if (L.pts.length > 60 && !(Math.abs(v) >= (L.labmin ?? 0))) continue; const t = named ? `${L.pts[i].name} ${L.sf(v)}` : L.sf(v), tw = g.measureText(t).width, X = x + R + 5 + tw > this.w ? x - R - 5 - tw : x + R + 5, b = [X, y - 8, tw + 2, 16]; if (used.some(q => b[0] < q[0] + q[2] && q[0] < b[0] + b[2] && b[1] < q[1] + q[3] && q[1] < b[1] + b[3]) || lab.some(([j, a, c]) => j !== i && a > b[0] - R && a < b[0] + b[2] + R && c > y - 7 - R && c < y + 7 + R)) continue; used.push(b); g.lineWidth = 3.4; g.strokeStyle = dark() ? '#000b' : '#ffffffd9'; g.strokeText(t, X, y); g.fillStyle = ink('--ink'); g.fillText(t, X, y); n++; } }
  }
  barb(g, x, y, dd, ff) { // standard wind barb, m/s converted to knots
    if (!Stats.ok(dd) || !(ff > 0)) return; let k = Math.round(ff * 1.944 / 5) * 5; g.save(); g.translate(x, y); g.rotate(dd * Math.PI / 180); g.strokeStyle = g.fillStyle = ink('--ink'); g.lineWidth = 1.7; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -30); let p = -30; while (k >= 50) { g.moveTo(0, p); g.lineTo(10, p + 3); g.lineTo(0, p + 6); p += 8; k -= 50; } while (k >= 10) { g.moveTo(0, p); g.lineTo(10, p - 4); p += 5; k -= 10; } if (k >= 5) { if (p === -30) p += 5; g.moveTo(0, p); g.lineTo(5, p - 2); } g.stroke(); g.restore();
  }
  destroy() { this.ob.disconnect(); cancelAnimationFrame(this.raf); }
}
/* play / step / scrub for anything indexed 0..n-1 */
class Clock {
  constructor(o) { // {n, t, label(t), on(t), fps, id}
    this.o = o; this.r = h('input', { type: 'range', id: o.id || 'clock', min: 0, max: o.n - 1, value: o.t ?? o.n - 1, 'aria-label': o.aria || 'Time', oninput: () => { this.stop(); this.set(+this.r.value); } });
    this.b = h('button', { type: 'button', onclick: () => this.on ? this.stop() : this.play() }, 'Play'); this.out = h('output'); const st = (d, t, l) => h('button', { type: 'button', 'aria-label': l, onclick: () => { this.stop(); this.set(this.t + d); } }, t);
    this.extra = h('div.spark'); this.el = h('div.time', h('div.btns', this.b, st(-1, '‹', 'Back one step'), st(1, '›', 'Forward one step')), h('div.track', this.r), this.out, this.extra); this.t = o.t ?? o.n - 1; this.out.textContent = o.label(this.t);
  }
  set(t) { this.t = Math.max(0, Math.min(this.o.n - 1, t)); this.r.value = this.t; this.r.setAttribute('aria-valuetext', this.o.label(this.t)); this.out.textContent = this.o.label(this.t); this.o.on(this.t); }
  play() { if (this.t >= this.o.n - 1) this.set(0); this.on = setInterval(() => { if (!this.el.isConnected) return this.stop(); this.t >= this.o.n - 1 ? this.stop() : this.set(this.t + 1); }, 1000 / (this.o.fps || 6)); this.b.textContent = 'Pause'; }
  stop() { clearInterval(this.on); this.on = 0; this.b.textContent = 'Play'; }
}
