const Views = {};
Views.overview = {
  need: ['monthly', 'geo', 'daily', 'runoff', 'synop'],
  render(root) {
    const B = [1961, 1990], ann = C.nat('tmean', 'ann', B), last = C.slice(ann, [C.y1 - 9, C.y1]), warm = Stats.mean(last), tr = Stats.trend(Array.from(ann).slice(20), C.y0 + 20);
    const order = d3.range(C.ny).sort((a, b) => ann[b] - ann[a]), hot = order[0], D = NIMH.daily, S = NIMH.synop, R = NIMH.runoff;
    const map = new ReliefMap({ click: p => location.hash = 'station-' + p.slug }), L = Layers.monthly({ v: 'tmean', s: 'ann', anom: true, base: B }); L.label = false;
    const st = h('div.stripes', h('canvas', { 'aria-hidden': 'true' }), h('input', { id: 'stripe-year', type: 'range', min: 0, max: C.ny - 1, value: hot, 'aria-label': 'Year shown on the map' }));
    const coldest = order[order.length - 1];
    root.append(h('section.band.hero',
      h('div', h('h1', `Bulgaria is ${fmt(warm, 1)} °C warmer than it was in 1961–1990`),
        h('p.lede', `The average of ${C.core.length} weather stations over the last ten years, ${C.y1 - 9}–${C.y1}. Slide along the stripes to see any year on the map.`),
        h('div.figs', [[`+${fmt(tr.slope * 10, 2)} °C`, `per decade since ${C.y0 + 20} (95% range ${fmt(tr.lo * 10, 2)} to ${fmt(tr.hi * 10, 2)})`], [String(C.y0 + hot), `warmest year on record, ${sgn(ann[hot], 1)} °C`], [String(order.slice(0, 10).filter(i => i >= C.ny - 11).length) + ' of 10', `warmest years fall in ${C.y1 - 10}–${C.y1}`], [String(C.y0 + coldest), `coldest year, ${sgn(ann[coldest], 1)} °C`]].map(([b, t]) => h('div', h('b', b), h('span', t))))),
      map.el), st);
    map.layer(L); const paint = Overview.stripes(st, ann, i => { map.go(i); map.stamp.replaceChildren(String(C.y0 + i), h('small', `${sgn(ann[i], 1)} °C against 1961–1990`)); }, hot);
    const obs = new ResizeObserver(paint); obs.observe(st);

    const g = h('div.grid'), sec = h('section.band', h('div.sechead', h('h2', 'What the records show'), h('p.lede', 'Six results from the six decades of monthly data, the daily rain gauges and the live networks. Each opens into its own section.')), g); root.append(sec);
    const more = (t, u) => h('a.more', { href: u }, t);
    // 1 seasons
    const ms = d3.range(12).map(m => Stats.trend(C.nat('tmean', m, B), C.y0)), pk = d3.maxIndex(ms, d => d.slope), lk = d3.minIndex(ms, d => d.slope);
    g.append(card(6, `${MONTHS[pk]} warms ${Math.round(ms[pk].slope / ms[lk].slope)} times faster than ${MONTHS[lk]}`, `Change in mean temperature per decade, ${C.y0}–${C.y1}. Lines show the 95% range; pale bars are not statistically significant.`,
      (el, w) => bars(el, w, { labels: MON, y: ms.map(d => d.slope * 10), lo: ms.map(d => d.lo * 10), hi: ms.map(d => d.hi * 10), color: () => 'var(--c2)', op: i => ms[i].p < .05 ? 1 : .4, unit: ' °C', yf: v => fmt(v, 1), h: 260, head: i => MONTHS[i], rows: i => [{ v: sgn(ms[i].slope * 10, 2, ' °C'), k: 'per decade' }, { v: pval(ms[i].p), k: 'Mann–Kendall' }] }),
      () => ({ cols: [{ t: 'Month', l: 1 }, { t: '°C per decade', d: 2 }, { t: 'Low', d: 2 }, { t: 'High', d: 2 }, { t: 'p', d: 3 }], rows: ms.map((d, i) => [MONTHS[i], d.slope * 10, d.lo * 10, d.hi * 10, d.p]) }), more('Trends in detail', '#change')).el);
    // 2 records
    const rec = Overview.records(), dec = d3.range(0, C.ny, 5).map(k => ({ l: `${C.y0 + k}–${String(C.y0 + k + 4).slice(2)}`, h: d3.sum(rec.hot.slice(k, k + 5)), c: d3.sum(rec.cold.slice(k, k + 5)) })), rk = 2020 - C.y0, rh = d3.sum(rec.hot.slice(rk)), rc = d3.sum(rec.cold.slice(rk));
    g.append(card(6, `Since 2020: ${rh} heat records still standing, ${rc} cold ones`, `Each of ${C.core.length} stations holds one record high and one record low for every calendar month. Bars count the five-year period in which those ${C.core.length * 24} records were set.`,
      (el, w) => { const f = frame(el, w, 260, { t: 24, r: 8, b: 28, l: 44 }), x = d3.scaleBand().domain(d3.range(dec.length)).range([0, f.W]).padding(.25), m = d3.max(dec, d => Math.max(d.h, d.c)), y = d3.scaleLinear().domain([-m, m]).nice().range([f.H, 0]); axY(f, y, { fm: v => fmt(Math.abs(v), 0) });
        dec.forEach((d, i) => { const bw = Math.min(24, x.bandwidth()), X = x(i) + (x.bandwidth() - bw) / 2; f.g.append('rect').attr('x', X).attr('width', bw).attr('y', y(d.h)).attr('height', y(0) - y(d.h)).attr('rx', 3).attr('fill', 'var(--c2)'); f.g.append('rect').attr('x', X).attr('width', bw).attr('y', y(0) + 1).attr('height', y(-d.c) - y(0)).attr('rx', 3).attr('fill', 'var(--c1)'); if (i % (w < 520 ? 3 : 2) === 0) f.g.append('text').attr('x', x(i) + x.bandwidth() / 2).attr('y', f.H + 18).attr('text-anchor', 'middle').text(d.l); f.g.append('rect').attr('x', x(i)).attr('width', x.bandwidth()).attr('height', f.H).attr('fill', 'transparent').on('pointermove', e => Tip.show(e, d.l, [{ c: 'var(--c2)', v: d.h, k: 'record highs' }, { c: 'var(--c1)', v: d.c, k: 'record lows' }])).on('pointerleave', Tip.hide); }); swatches(el, [['Record highs (up)', 'var(--c2)'], ['Record lows (down)', 'var(--c1)']], true); },
      () => ({ cols: [{ t: 'Years', l: 1 }, { t: 'Record highs', d: 0 }, { t: 'Record lows', d: 0 }], rows: dec.map(d => [d.l, d.h, d.c]) }), more('Records at each station', '#station-' + State.station)).el);
    // 3 precipitation
    const pr = C.nat('prec', 'ann', B), pn = C.natNorm('prec', 'ann', B), pt = Stats.trend(pr, C.y0), pct = Array.from(pr, v => 100 * v / pn);
    g.append(card(6, pt.p > .05 ? 'Rainfall swings widely but shows no long-term trend' : 'Rainfall shows a long-term trend', `Annual precipitation as a percentage above or below the 1961–1990 mean of ${fmt(pn, 0)} mm. Trend ${sgn(pt.slope * 10, 1)} mm per decade, ${pval(pt.p)}.`,
      (el, w) => bars(el, w, { labels: C.years, y: pct, color: i => pct[i] < 0 ? '#b9782a' : '#249186', lw: 44, lab: d => d % 10 === 0, h: 260, unit: '%', yf: v => sgn(v, 0), d: 0, rows: i => [{ v: sgn(pct[i], 0, '%'), k: 'of normal' }, { v: fmt(pn + pr[i], 0, ' mm'), k: 'station mean' }] }),
      () => ({ cols: [{ t: 'Year', l: 1, f: String }, { t: 'mm', d: 0 }, { t: '% from normal', d: 0 }], rows: C.years.map((y, i) => [y, pn + pr[i], pct[i]]) }), more('Drought index', '#change')).el);
    // 4 biggest rain days
    const top = Rain.top(1, 8); const tp = top[0];
    g.append(card(6, `${D.stations[tp.i].name} took ${fmt(tp.v, 0)} mm in a day`, `The heaviest 24-hour totals at ${D.stations.length} gauges since January 2022.`,
      el => rank(el, top.map(r => ({ k: `${D.stations[r.i].name}, ${dfmt(D.date(r.t))}`, v: r.v, unit: ' mm' })), { name: '17em', unit: ' mm' }),
      () => ({ cols: [{ t: 'Station', l: 1 }, { t: 'Date', l: 1 }, { t: 'mm' }], rows: top.map(r => [D.stations[r.i].name, dfmt(D.date(r.t)), r.v]) }), more('Daily rain and snow', '#rain')).el);
    // 5 rivers
    const rt = R.nd - 1, rs = R.gauges.map((x, i) => ({ x, r: x.qavg ? R.q[i][rt] / x.qavg : NaN })).filter(d => Stats.ok(d.r) && R.q[d.x.i][rt] != null), low = rs.filter(d => d.r < .5).length;
    const med = d3.range(R.nd).map(t => Stats.quant(R.gauges.map((x, i) => x.qavg && R.q[i][t] != null ? 100 * R.q[i][t] / x.qavg : NaN), .5));
    g.append(card(6, `${low} of ${rs.length} river gauges run below half their usual flow`, `${dfmt(R.date(rt))}. The line is the median gauge: flow as a percentage of its long-term mean.`,
      (el, w) => lines(el, w, { x: d3.range(R.nd).map(R.date), series: [{ name: 'Median gauge', color: 'var(--c1)', y: med, area: true }], min: 0, refs: [{ y: 100, name: 'Long-term mean, 100%' }], unit: '%', h: 240, vf: v => fmt(v, 0, '%') }),
      () => ({ cols: [{ t: 'Date', l: 1 }, { t: '% of mean', d: 0 }], rows: med.map((v, t) => [isoDay(R.date(t)), v]) }), more('River network', '#rivers')).el);
    // 6 inversion
    const inv = Weather.inversions(), sofia = S.stations.find(s => s.wmo === 15614), ch = S.stations.find(s => s.wmo === 15613);
    g.append(card(6, `The summit above Sofia was warmer than the city ${fmt(100 * inv.share, 0)}% of the time`, `Temperature on Cherni Vrah (2,286 m) minus Sofia (${sofia.elev} m), every three hours since ${dfmt(S.time(0), { day: 'numeric', month: 'long' })}. Above zero, cold air is trapped in the valley.`,
      (el, w) => lines(el, w, { x: d3.range(S.n).map(S.time), series: [{ name: 'Summit minus city', color: 'var(--c1)', y: inv.d, width: 1.5 }], refs: [{ y: 0, name: 'Inversion above this line' }], unit: ' °C', h: 240, head: d => d.toUTCString().slice(5, 22) + ' UTC', xf: d3.utcFormat('%-d %b'), vf: v => sgn(v, 1, ' °C') }),
      () => ({ cols: [{ t: 'Time (UTC)', l: 1 }, { t: 'Difference °C' }], rows: inv.d.map((v, t) => [S.time(t).toISOString().slice(0, 16), v]).filter(r => Stats.ok(r[1])) }), more('Three-hourly weather', '#weather')).el);
    return () => { map.destroy(); obs.disconnect(); };
  },
};
const Overview = {
  records() { // year in which each standing monthly record was set (first occurrence)
    const hot = new Array(C.ny).fill(0), cold = new Array(C.ny).fill(0);
    for (const i of C.core) for (let m = 0; m < 12; m++) { const a = C.ser('tmax', i, m), b = C.ser('tmin', i, m); let x = -1, n = -1; for (let y = 0; y < C.ny; y++) { if (Stats.ok(a[y]) && (x < 0 || a[y] > a[x])) x = y; if (Stats.ok(b[y]) && (n < 0 || b[y] < b[n])) n = y; } hot[x]++; cold[n]++; }
    return { hot, cold };
  },
  stripes(box, a, on, start) {
    const c = $('canvas', box), r = $('input', box); let cur = start;
    const paint = () => { const w = box.clientWidth, H = c.clientHeight || 150, D = Math.min(2, devicePixelRatio || 1); c.width = w * D; c.height = H * D; const g = c.getContext('2d'); g.scale(D, D); const n = a.length, col = sym('div', 2.6), cw = w / n; a.forEach((v, i) => { g.fillStyle = col(v); g.fillRect(Math.floor(i * cw), 0, Math.ceil(cw) + 1, H); });
      box.querySelector('svg')?.remove(); const s = d3.select(box).append('svg').attr('width', w).attr('height', H).style('pointer-events', 'none'), y = d3.scaleLinear().domain(d3.extent(a)).range([H - 34, 18]), x = i => (i + .5) * cw;
      s.append('path').attr('d', d3.line((_, i) => x(i), v => y(v))(Array.from(a))).attr('fill', 'none').attr('stroke', '#fff').attr('stroke-width', 2).attr('style', 'filter:drop-shadow(0 0 2px #0008)');
      for (let yr = 1970; yr <= C.y1; yr += 10) s.append('text').attr('x', x(yr - C.y0)).attr('y', H - 10).attr('text-anchor', 'middle').text(yr);
      const k = s.append('g'); k.append('rect').attr('x', cur * cw).attr('width', cw).attr('height', H).attr('fill', 'none').attr('stroke', '#111').attr('stroke-width', 2.5); k.append('circle').attr('cx', x(cur)).attr('cy', y(a[cur])).attr('r', 5.5).attr('fill', '#fff').attr('stroke', '#111').attr('stroke-width', 2); };
    const set = i => { i = Math.max(0, Math.min(a.length - 1, i)); if (i === cur && paint.on) return; paint.on = 1; cur = i; r.value = i; paint(); on(i); };
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) set(Math.floor((e.clientX - box.getBoundingClientRect().left) / box.clientWidth * a.length)); });
    box.addEventListener('pointerdown', e => set(Math.floor((e.clientX - box.getBoundingClientRect().left) / box.clientWidth * a.length)));
    r.addEventListener('input', () => set(+r.value)); set(start); return paint;
  },
};
