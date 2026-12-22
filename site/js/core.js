/* Data loading, decoding, the climate model of the monthly series, and small DOM helpers. */
const $ = (s, r = document) => r.querySelector(s);
/* h('div.cls#id', {attrs, on...}, ...children): text children always become text nodes */
function h(tag, a, ...kids) {
  if (a == null || typeof a !== 'object' || a.nodeType || Array.isArray(a)) { kids.unshift(a); a = {}; }
  const [, t, rest] = tag.match(/^([a-z0-9]+)(.*)$/), e = document.createElement(t);
  for (const m of rest.matchAll(/([.#])([\w-]+)/g)) m[1] === '.' ? e.classList.add(m[2]) : e.id = m[2];
  for (const [k, v] of Object.entries(a)) if (v === false || v == null) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value' || k === 'checked') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEAS = { ann: 'Year', DJF: 'Winter', MAM: 'Spring', JJA: 'Summer', SON: 'Autumn' };
const fmt = (x, d = 1, u = '') => Number.isFinite(x) ? x.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−') + u : 'n/a';
const sgn = (x, d = 1, u = '') => Number.isFinite(x) ? (x > 0 && +x.toFixed(d) !== 0 ? '+' : '') + fmt(+x.toFixed(d) === 0 ? 0 : x, d, u) : 'n/a';
const pval = p => p < .001 ? 'p < 0.001' : 'p = ' + p.toFixed(p < .1 ? 3 : 2);
const DAY = 864e5;
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00Z') + n * DAY);
const dfmt = (d, o = { day: 'numeric', month: 'short', year: 'numeric' }) => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }).replace('Sept ', 'Sep ').replace(/Sept$/, 'Sep');
const isoDay = d => d.toISOString().slice(0, 10);
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n);
const ink = (() => { let p; return n => { p ||= document.body.appendChild(h('span', { hidden: true })); p.style.color = `var(${n})`; return getComputedStyle(p).color; }; })();

const bytes = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const unpack = (s, k = 1) => { const a = new Int16Array(bytes(s).buffer), o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] === -32768 ? NaN : a[i] / k; return o; };

/* Data files are plain scripts, so the site also opens straight from disk. */
const need = (() => {
  const seen = {};
  const one = n => seen[n] ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = `data/${n}.js`;
    s.onload = () => { (INIT[n] || (() => { }))(); res(); }; s.onerror = () => { delete seen[n]; rej(new Error(`data/${n}.js did not load`)); }; document.head.append(s);
  });
  return (...n) => Promise.all(n.map(one));
})();

/* ---- monthly climate ---- */
const VAR = {
  tmean: { name: 'Mean temperature', unit: ' °C', d: 1, kind: 't', how: 'mean' },
  tmax: { name: 'Highest temperature', unit: ' °C', d: 1, kind: 't', how: 'max' },
  tmin: { name: 'Lowest temperature', unit: ' °C', d: 1, kind: 't', how: 'min' },
  prec: { name: 'Precipitation', unit: ' mm', d: 0, kind: 'p', how: 'sum' },
  rh: { name: 'Relative humidity', unit: '%', d: 0, kind: 'h', how: 'mean' },
  pres: { name: 'Station pressure', unit: ' hPa', d: 1, kind: 's', how: 'mean' },
};
const BASES = [[1961, 1990], [1971, 2000], [1981, 2010], [1991, 2020]];
const State = { base: [1961, 1990], station: 'sofia' };
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let C; // climate
const INIT = {
  monthly() {
    const M = NIMH.monthly, raw = {}; for (const k in M.data) raw[k] = unpack(M.data[k], M.scale[k]);
    const st = M.stations.map((s, i) => ({ ...s, i, slug: slug(s.en) })), ny = M.ny, y0 = M.y0, memo = new Map(), nm = ny * 12;
    const at = (v, i, y, m) => raw[v][i * nm + y * 12 + m];
    const row = (v, i) => raw[v].subarray(i * nm, (i + 1) * nm);
    const months = { ann: d3.range(12), DJF: [-1, 0, 1], MAM: [2, 3, 4], JJA: [5, 6, 7], SON: [8, 9, 10] };
    const ser = (v, i, s) => { // yearly series of a month (0-11), season or year; needs every month
      const key = v + i + '|' + s; if (memo.has(key)) return memo.get(key);
      const ms = typeof s === 'number' ? [s] : months[s], r = row(v, i), how = VAR[v].how, o = new Float64Array(ny);
      for (let y = 0; y < ny; y++) {
        let a = how === 'max' ? -Infinity : how === 'min' ? Infinity : 0;
        for (const m of ms) { const x = y * 12 + m < 0 ? NaN : r[y * 12 + m]; if (!(x === x)) { a = NaN; break; } a = how === 'max' ? Math.max(a, x) : how === 'min' ? Math.min(a, x) : a + x; }
        o[y] = how === 'mean' ? a / ms.length : a;
      }
      memo.set(key, o); return o;
    };
    const slice = (a, [p, q]) => a.subarray(p - y0, q - y0 + 1);
    const norm = (v, i, s, b = State.base) => { const w = slice(ser(v, i, s), b), n = Stats.clean(w).length; return n >= w.length * .7 ? Stats.mean(w) : NaN; };
    let miss = st.map(s => { let n = 0; for (const x of row('tmean', s.i)) n += x !== x; return n; });
    const core = st.filter(s => miss[s.i] <= 45).map(s => s.i); // near-complete since 1961
    /* national series: mean station anomaly; gaps cannot bias it the way raw means would */
    const nat = (v, s, b = State.base) => {
      const key = 'N' + v + s + b; if (memo.has(key)) return memo.get(key);
      const ms = typeof s === 'number' ? [s] : months[s], o = new Float64Array(ny).fill(NaN);
      const nm2 = ms.map(m => core.map(i => norm(v, i, (m + 12) % 12, b)));
      for (let y = 0; y < ny; y++) {
        const parts = ms.map((m, k) => Stats.mean(core.map((i, j) => (y * 12 + m < 0 ? NaN : row(v, i)[y * 12 + m]) - nm2[k][j])));
        o[y] = VAR[v].how === 'sum' ? parts.reduce((a, x) => a + x, 0) : parts.reduce((a, x) => a + x, 0) / parts.length;
      }
      memo.set(key, o); return o;
    };
    const natNorm = (v, s, b = State.base) => Stats.mean(core.map(i => norm(v, i, s, b)));
    C = { st, ny, y0, y1: y0 + ny - 1, nm, raw, at, row, ser, norm, nat, natNorm, core, slice, years: d3.range(y0, y0 + ny), flags: M.flags, breaks: M.breaks, bySlug: Object.fromEntries(st.map(s => [s.slug, s])), miss };
  },
  daily() {
    const D = NIMH.daily; D.P = unpack(D.prec, 10); D.S = unpack(D.snow); D.F = bytes(D.ph); delete D.prec; delete D.snow; delete D.ph;
    D.stations.forEach((s, i) => { s.i = i; s.name = NAMES[s.id] || s.en.replace(/^vr\.|^s\./, '').replace(/^TS/, 'Ts').replace(/([a-z])([A-Z])/g, '$1 $2'); s.slug = slug(s.name) + '-' + s.id; });
    D.row = (A, i) => A.subarray(i * D.nd, (i + 1) * D.nd); D.date = t => addDays(D.d0, t); D.t = iso => Math.round((Date.parse(iso + 'T00:00Z') - Date.parse(D.d0 + 'T00:00Z')) / DAY);
  },
  runoff() { const R = NIMH.runoff; R.gauges.forEach((g, i) => { g.i = i; g.name = translit(g.river); g.at = translit(g.place); }); R.date = t => addDays(R.d0, t); },
  synop() { const S = NIMH.synop, k = { t: 10, td: 10, slp: 10, p0: 10, rr: 10, tend: 10, tx: 10, tn: 10, sun: 10, r24: 10, vis: 10, fg: 1, ff: 1 }; S.v = {}; for (const v in S.data) S.v[v] = unpack(S.data[v], k[v] || 1); delete S.data; S.stations.forEach((s, i) => s.i = i); S.at = (v, i, t) => S.v[v][i * S.n + t]; S.row = (v, i) => S.v[v].subarray(i * S.n, (i + 1) * S.n); S.time = t => new Date(Date.parse(S.t0) + t * 108e5); },
  geo() { NIMH.geo.z = new Int16Array(bytes(NIMH.geo.elev).buffer); },
};
/* station file spellings that are cut off or inconsistent */
const NAMES = { 2020: 'Doktor Yosifovo', 3010: 'Vratsa', 3040: 'Knezha', 3050: 'Oryahovo', 5510: 'Cherni Osam', 7580: 'Polski Trambesh', 21010: 'Ruse', 21030: 'Obraztsov Chiflik', 24010: 'Silistra', 28050: 'Lyulyakovo', 28060: 'Sredets', 42010: 'Stara Zagora', 43040: 'Lyubimets', 44010: 'Kardzhali', 44040: 'Ivaylovgrad', 41430: 'Zlati Voyvoda', 46440: 'Parvomay', 47010: 'Pazardzhik', 47050: 'Panagyurishte', 45040: 'Raykovo', 61111: 'Parvomay (Petrich)', 61600: 'Gaytaninovo', 62010: 'Kyustendil', 63406: 'Chuypetlovo', 64210: 'Murgash', 26020: 'Shabla', 26030: 'Cape Kaliakra' };
function translit(s) { // Bulgaria's official transliteration law
  const m = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya' };
  return s.replace(/^(с|гр|лет|сп|м)\.\s?/, '').replace(/ия(?![а-я])/g, 'ia').replace(/[а-яА-Я]/g, c => { const l = m[c.toLowerCase()] ?? c; return c === c.toLowerCase() ? l : l[0].toUpperCase() + l.slice(1); }).replace(/ - (м|m)\./, ', ').replace('gara ', '').replace(' lk', '').trim();
}
