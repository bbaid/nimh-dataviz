/* Layer factory: turns every dataset into something the map can draw at time t */
const Layers = {
  nice: v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(k => k * p >= v) * p; },
  monthly({ v, s, anom, base = State.base }) {
    const V = VAR[v], sers = C.st.map(st => { const a = C.ser(v, st.i, s); if (!anom) return a; const n = C.norm(v, st.i, s, base); return V.kind === 'p' ? Float64Array.from(a, x => 100 * (x / n - 1)) : Float64Array.from(a, x => x - n); });
    const all = sers.flatMap(a => Stats.clean(a)), d = anom && V.kind === 'p' ? 0 : V.d, unit = anom && V.kind === 'p' ? '%' : V.unit; let col;
    if (anom) { const m = Layers.nice(Stats.quant(all.map(Math.abs), .985)); col = sym(V.kind === 'p' || V.kind === 'h' ? 'wet' : 'div', V.kind === 'p' ? Math.min(150, m) : m); }
    else if (V.kind === 't') { const [lo, hi] = [Stats.quant(all, .005), Stats.quant(all, .998)]; col = scale('heat', Math.floor(lo / 5) * 5, Math.ceil(hi / 5) * 5); } else col = scale('seq', V.kind === 'p' ? 0 : Math.floor(Stats.quant(all, .02) / 5) * 5, Layers.nice(Stats.quant(all, .995)), V.kind === 'p' ? { pow: .7 } : {});
    const nm = typeof s === 'number' ? MONTHS[s] : s === 'ann' ? 'Annual' : SEAS[s];
    return { key: 'clim', pts: C.st.map(x => ({ ...x, name: x.en })), n: C.ny, val: t => sers.map(a => a[t]), sers, col, mode: anom ? 'idw' : V.kind === 't' || V.kind === 's' ? 'lapse' : 'idw', name: anom ? `against ${base[0]}–${base[1]}` : (typeof s === 'number' ? nm : nm.toLowerCase()) + ' ' + V.name.toLowerCase(), legend: `${V.name}${anom ? ' difference' : ''}, ${unit.trim()}`, f: x => anom ? sgn(x, d, unit) : fmt(x, d, unit), sf: x => anom ? sgn(x, d) : fmt(x, d), lf: x => anom ? sgn(x, m1(col)) : fmt(x, 0), time: t => String(C.y0 + t), title: `${nm}, ${V.name.toLowerCase()}` };
  },
  rain(win) {
    const D = NIMH.daily, nd = D.nd, cs = Layers._cs ||= (() => { const o = new Float32Array(D.P.length), m = new Uint16Array(D.P.length); for (let i = 0; i < D.stations.length; i++) { let s = 0, k = 0; for (let t = 0; t < nd; t++) { const v = D.P[i * nd + t]; v === v ? s += v : k++; o[i * nd + t] = s; m[i * nd + t] = k; } } return { o, m }; })();
    const at = (i, t) => { const j = i * nd + t, k = t - win, a = cs.o[j] - (k >= 0 ? cs.o[i * nd + k] : 0), g = cs.m[j] - (k >= 0 ? cs.m[i * nd + k] : 0); return g > win * .1 ? NaN : Math.max(0, a); };
    return { key: 'daily', pts: D.stations, n: nd, val: t => D.stations.map((_, i) => at(i, t)), at, col: scale('seq', 0, { 1: 100, 3: 150, 7: 200, 30: 300, 90: 500 }[win], { pow: .5 }), mode: 'idw', name: win === 1 ? 'in 24 hours' : `in ${win} days`, legend: `Precipitation in ${win === 1 ? '24 hours' : win + ' days'}, mm`, f: v => fmt(v, 1, ' mm'), sf: v => fmt(v, 0), labmin: 1, maxlab: 40, time: t => dfmt(D.date(t)), title: 'Precipitation' };
  },
  snow() { const D = NIMH.daily; return { key: 'snow', pts: D.stations, n: D.nd, val: t => D.stations.map((_, i) => D.S[i * D.nd + t]), at: (i, t) => D.S[i * D.nd + t], col: scale('snow', 0, 150, { pow: .5 }), mode: null, name: 'snow on the ground', legend: 'Snow depth, cm', f: v => fmt(v, 0, ' cm'), sf: v => fmt(v, 0), labmin: 1, time: t => dfmt(D.date(t)), title: 'Snow depth' }; },
  syn(v) {
    const S = NIMH.synop, T = { t: ['Temperature', ' °C', 1, 'lapse', () => scale('heat', -20, 40)], rh: ['Relative humidity', '%', 0, 'idw', () => scale('seq', 20, 100)], slp: ['Sea-level pressure', ' hPa', 1, 'smooth', () => { const [a, b] = [.02, .98].map(q => Stats.quant(S.v.slp, q)); return scale('div', Math.floor(a / 4) * 4, Math.ceil(b / 4) * 4); }], ff: ['Wind speed', ' m/s', 0, null, () => scale('seq', 0, 25, { pow: .7 })], n: ['Cloud cover', '/8', 0, 'idw', () => scale('seq', 0, 8)], vis: ['Visibility', ' km', 1, null, () => scale('seq', 0, 50, { pow: .5 })] }[v];
    const at = v === 'rh' ? (i, t) => Weather.rh(S.at('t', i, t), S.at('td', i, t)) : v === 'n' ? (i, t) => Math.min(8, S.at('n', i, t)) : (i, t) => S.at(v, i, t);
    return { key: v === 'slp' ? 'synp' : 'syn', pts: S.stations.map(s => ({ ...s, name: s.en })), n: S.n, val: t => S.stations.map((_, i) => at(i, t)), at, col: T[4](), mode: T[3], iso: v === 'slp' ? 1 : 0, name: T[0].toLowerCase(), legend: T[0] + ', ' + (v === 'n' ? 'eighths of sky' : T[1].trim()), f: x => fmt(x, T[2], T[1]), sf: x => fmt(x, v === 'slp' ? 0 : v === 'vis' ? 0 : T[2]), time: t => S.time(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC', title: T[0], arrows: v === 'ff' || v === 'slp' ? t => ({ dd: S.stations.map((_, i) => S.at('dd', i, t)), ff: S.stations.map((_, i) => S.at('ff', i, t)) }) : null, extra: (i, t) => [{ v: fmt(S.at('ff', i, t), 0, ' m/s'), k: 'wind' }] };
  },
  river() {
    const R = NIMH.runoff, at = (i, t) => { const g = R.gauges[i], q = R.q[i][t]; return g.qavg && q != null ? 100 * q / g.qavg : NaN; }, col = scale('wet', Math.log(10), Math.log(1000)), c = v => Stats.ok(v) ? col(Math.log(Math.max(1, v))) : null; Object.assign(c, col, { t: v => col.t(Math.log(Math.max(1, v))) });
    return { key: 'riv', pts: R.gauges.map(g => ({ ...g, name: `${g.name}, ${g.at}` })), n: R.nd, val: t => R.gauges.map((_, i) => at(i, t)), at, col: c, mode: null, rivers: t => r => r.g >= 0 ? c(at(r.g, t)) : null, name: 'of long-term mean flow', legend: 'Flow, % of long-term mean', lf: x => fmt(Math.exp(x), 0), f: v => fmt(v, 0, '%'), sf: v => fmt(v, 0) + '%', maxlab: 26, labmin: 0, time: t => dfmt(R.date(t)), title: 'River flow', extra: (i, t) => [{ v: fmt(R.q[i][t], 2, ' m³/s'), k: `now; mean ${fmt(R.gauges[i].qavg, 2)}` }] };
  },
};
const m1 = c => c.hi < 5 && c.hi % 2 ? 1 : 0;
Views.map = {
  need: ['monthly', 'geo'],
  render(root) {
    const S = State.map ||= { set: 'monthly', v: 'tmean', s: 'ann', anom: true, win: 1, syn: 't', surf: true, sel: 'Sofia' }, tools = h('div.bar'), side = h('aside.side', { 'aria-label': 'Selected station' }), slot = h('div'); let clock, L, seq = 0;
    const map = new ReliefMap({ surf: S.surf, click: (p, i) => { S.sel = p.name; map.sel = i; map.paint(); detail(); } });
    root.append(h('section.band', h('div.sechead', h('h2', 'Weather and climate map'), h('p.lede', 'Pick a dataset, press play, click a station. The surface between stations is estimated: temperature and pressure follow the terrain height, the rest is distance-weighted.')), tools, h('div.atlas', { style: 'margin-top:16px' }, h('div', map.el, slot), side)));
    const ctl = () => {
      const o = [fieldset('Dataset', seg('Dataset', [['monthly', 'Climate 1961–2025'], ['rain', 'Daily rain'], ['snow', 'Snow'], ['syn', '3-hourly weather'], ['river', 'Rivers']], S.set, k => { S.set = k; load(); }))];
      if (S.set === 'monthly') o.push(field('Variable', pick('map-var', Object.entries(VAR).map(([k, v]) => [k, v.name]), S.v, v => { S.v = v; load(true); })), field('Period', pick('map-season', [...Object.entries(SEAS), ...MONTHS.map((m, i) => [i, m])], S.s, v => { S.s = isNaN(v) ? v : +v; load(true); })), fieldset('Show', seg('Show', [[true, 'Difference'], [false, 'Value']], S.anom, v => { S.anom = v; load(true); })), S.anom && field('Compared with', Base(() => load(true))));
      if (S.set === 'rain') o.push(fieldset('Total over', seg('Total over', [[1, '1 day'], [3, '3'], [7, '7'], [30, '30'], [90, '90 days']], S.win, v => { S.win = v; load(true); })), field('Jump to', h('input#map-date', { type: 'date', min: NIMH.daily?.d0, max: NIMH.daily && isoDay(NIMH.daily.date(NIMH.daily.nd - 1)), onchange: e => { const t = NIMH.daily.t(e.target.value); if (t >= 0) clock.set(t); } })));
      if (S.set === 'syn') o.push(field('Variable', pick('map-syn', [['t', 'Temperature'], ['slp', 'Pressure and wind'], ['ff', 'Wind speed'], ['rh', 'Humidity'], ['n', 'Cloud cover'], ['vis', 'Visibility']], S.syn, v => { S.syn = v; load(true); })));
      if (S.set !== 'river' && S.set !== 'snow') o.push(fieldset('Between stations', seg('Between stations', [[true, 'Surface'], [false, 'Off']], S.surf, v => { S.surf = map.surf = v; map.go(map.t); })));
      tools.replaceChildren(...o.filter(Boolean));
    };
    const load = async keep => {
      const my = ++seq, n = { monthly: 'monthly', rain: 'daily', snow: 'daily', syn: 'synop', river: 'runoff' }[S.set]; if (!NIMH[n]?.nd && !NIMH[n]?.n && !NIMH[n]?.ny) map.stamp.textContent = 'Loading…'; await need(n); if (my !== seq || !root.isConnected) return; ctl();
      L = S.set === 'monthly' ? Layers.monthly(S) : S.set === 'rain' ? Layers.rain(S.win) : S.set === 'snow' ? Layers.snow() : S.set === 'syn' ? Layers.syn(S.syn) : Layers.river();
      const was = keep && clock ? clock.t : S['t_' + S.set] ?? L.n - 1; clock?.stop(); map.surf = S.surf; map.sel = L.pts.findIndex(p => p.name === S.sel); if (map.sel < 0) { map.sel = L.pts.findIndex(p => p.name.startsWith('Sofia')); if (map.sel < 0) map.sel = 0; } map.layer(L);
      clock = new Clock({ n: L.n, t: was, label: L.time, fps: S.set === 'monthly' ? 4 : 9, id: 'map-time', aria: 'Date on the map', on: t => { S['t_' + S.set] = t; map.go(t); map.stamp.replaceChildren(L.time(t), h('small', L.title)); detail(); } }); slot.replaceChildren(clock.el); clock.set(was);
    };
    const detail = () => {
      const p = L.pts[map.sel], t = map.t, at = L.at || ((i, k) => L.sers[i][k]), v = map.vals[map.sel], X = L.n > 120 ? d3.range(Math.max(0, t - 60), Math.min(L.n, t + 61)) : d3.range(L.n), Y = X.map(k => at(map.sel, k)), lab = S.set === 'monthly' ? X.map(k => C.y0 + k) : X.map(k => S.set === 'syn' ? NIMH.synop.time(k) : S.set === 'river' ? NIMH.runoff.date(k) : NIMH.daily.date(k));
      const ord = d3.range(L.pts.length).filter(i => Stats.ok(map.vals[i])).sort((a, b) => map.vals[b] - map.vals[a]), chart = h('div'), row = i => [L.pts[i].name, map.vals[i], i];
      const url = S.set === 'monthly' ? 'station-' + p.slug : S.set === 'syn' ? 'weather' : S.set === 'river' ? 'rivers' : 'rain';
      side.replaceChildren(h('div', h('h3', p.name), h('p.note', `${p.elev != null ? fmt(p.elev, 0) + ' m' : ''}${p.bg ? ' · ' + p.bg : ''}`)), h('div', h('span.big', Stats.ok(v) ? L.f(v) : 'No reading'), h('p.note', L.name)), chart, h('a.more', { href: '#' + url, onclick: () => { if (S.set === 'monthly') State.station = p.slug; else if (S.set === 'syn') State.syn = p.wmo; else if (S.set === 'river') State.gauge = p.id; else State.rain = p.id; } }, 'Open full profile'),
        h('div', h('h3', { style: 'margin-bottom:4px' }, `${ord.length} stations at this time`), table([{ t: 'Station', l: 1 }, { t: L.legend.split(', ').pop(), f: x => L.sf(x) }], [...ord.slice(0, 5), ...ord.slice(-3)].map(row), { onrow: r => { S.sel = r[0]; map.sel = r[2]; map.paint(); detail(); } })));
      requestAnimationFrame(() => chart.clientWidth && lines(chart, chart.clientWidth, { x: lab, series: [{ name: p.name, color: 'var(--c1)', y: Y, width: 1.8 }], h: 150, left: 40, min: S.set === 'monthly' || S.set === 'syn' ? undefined : 0, vf: L.f, xt: undefined, xf: S.set === 'monthly' ? d3.format('d') : d3.utcFormat('%-d %b'), head: (_, i) => L.time(X[i]), over: (f, x, y) => { const k = X.indexOf(t); f.g.append('line').attr('x1', x(lab[k])).attr('x2', x(lab[k])).attr('y2', f.H).attr('stroke', 'var(--red)').attr('stroke-width', 1.5); }, click: k => clock.set(X[k]) }));
    };
    load(); return () => { clock?.stop(); map.destroy(); };
  },
};
const Base = on => pick('base-period', BASES.map(b => [b.join('-'), b.join('–')]), State.base.join('-'), v => { State.base = v.split('-').map(Number); on(); });
