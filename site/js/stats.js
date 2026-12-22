/* Statistics used by every view. Pure functions; NaN marks missing values. */
const Stats = (() => {
  const ok = Number.isFinite;
  const clean = a => Array.from(a).filter(ok);
  const sum = a => { let s = 0; for (const x of a) if (ok(x)) s += x; return s; };
  const mean = a => { let s = 0, n = 0; for (const x of a) if (ok(x)) { s += x; n++; } return n ? s / n : NaN; };
  const sd = a => { const c = clean(a), m = mean(c); return c.length > 1 ? Math.sqrt(c.reduce((s, x) => s + (x - m) ** 2, 0) / (c.length - 1)) : NaN; };
  const quant = (a, p) => { const c = clean(a).sort((x, y) => x - y); if (!c.length) return NaN; const h = (c.length - 1) * p, i = Math.floor(h); return c[i] + (h - i) * ((c[i + 1] ?? c[i]) - c[i]); };
  const extent = a => { let lo = Infinity, hi = -Infinity; for (const x of a) if (ok(x)) { if (x < lo) lo = x; if (x > hi) hi = x; } return [lo, hi]; };

  function pcdf(z) { // standard normal CDF (Numerical Recipes erfc, |error| < 1.2e-7)
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + .5 * x);
    const e = t * Math.exp(-x * x - 1.26551223 + t * (1.00002368 + t * (.37409196 + t * (.09678418 + t * (-.18628806 + t * (.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-.82215223 + t * .17087277)))))))));
    return z > 0 ? 1 - e / 2 : e / 2;
  }
  function pinv(p) { // inverse normal CDF (Acklam)
    if (p <= 0) return -Infinity; if (p >= 1) return Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
    const tail = q => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    if (p < .02425) return tail(Math.sqrt(-2 * Math.log(p)));
    if (p > .97575) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
    const q = p - .5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  /* Theil-Sen slope with a 95 % interval and the Mann-Kendall test (tie-corrected). */
  function trend(y, x0 = 0) {
    const xs = [], ys = []; y.forEach((v, i) => { if (ok(v)) { xs.push(i + x0); ys.push(v); } });
    const n = ys.length; if (n < 10) return null;
    const sl = []; let S = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = ys[j] - ys[i]; sl.push(d / (xs[j] - xs[i])); S += Math.sign(d); }
    sl.sort((a, b) => a - b);
    const ties = new Map(); ys.forEach(v => ties.set(v, (ties.get(v) || 0) + 1));
    let v = n * (n - 1) * (2 * n + 5); ties.forEach(t => v -= t * (t - 1) * (2 * t + 5)); v /= 18;
    const z = S === 0 ? 0 : (S - Math.sign(S)) / Math.sqrt(v), p = 2 * (1 - pcdf(Math.abs(z)));
    const med = quant(sl, .5), C = 1.96 * Math.sqrt(v), N = sl.length;
    const lo = sl[Math.max(0, Math.round((N - C) / 2) - 1)], hi = sl[Math.min(N - 1, Math.round((N + C) / 2))];
    const b0 = quant(ys, .5) - med * quant(xs, .5);
    return { slope: med, lo, hi, p, n, at: x => b0 + med * x, x0: xs[0], x1: xs[n - 1] };
  }
  function ols(x, y) {
    let n = 0, sx = 0, sy = 0; for (let i = 0; i < x.length; i++) if (ok(x[i]) && ok(y[i])) { n++; sx += x[i]; sy += y[i]; }
    const mx = sx / n, my = sy / n; let xx = 0, xy = 0, yy = 0;
    for (let i = 0; i < x.length; i++) if (ok(x[i]) && ok(y[i])) { xx += (x[i] - mx) ** 2; xy += (x[i] - mx) * (y[i] - my); yy += (y[i] - my) ** 2; }
    const b = xy / xx; return { b, a: my - b * mx, r: xy / Math.sqrt(xx * yy), n };
  }
  const corr = (x, y) => ols(x, y).r;
  function loess(y, span = .35) { // local linear, tricube weights
    const n = y.length, k = Math.max(5, Math.round(n * span)), out = new Array(n).fill(NaN);
    const idx = []; y.forEach((v, i) => ok(v) && idx.push(i)); if (idx.length < 8) return out;
    for (let i = idx[0]; i <= idx[idx.length - 1]; i++) {
      const near = idx.map(j => [Math.abs(j - i), j]).sort((a, b) => a[0] - b[0]).slice(0, k), h = near[near.length - 1][0] + 1e-9;
      let w0 = 0, wx = 0, wy = 0, wxx = 0, wxy = 0;
      for (const [d, j] of near) { const w = (1 - (d / h) ** 3) ** 3 + 1e-6; w0 += w; wx += w * j; wy += w * y[j]; wxx += w * j * j; wxy += w * j * y[j]; }
      const D = w0 * wxx - wx * wx, b = (w0 * wxy - wx * wy) / D; out[i] = (wy - b * wx) / w0 + b * i;
    }
    return out;
  }
  const lg = x => { const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, .001208650973866179, -5.395239384953e-6]; let y = x, t = x + 5.5; t -= (x + .5) * Math.log(t); let s = 1.000000000190015; for (const c of g) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); };
  function gammp(a, x) { // regularised lower incomplete gamma
    if (x <= 0) return 0;
    if (x < a + 1) { let ap = a, d = 1 / a, s = d; for (let i = 0; i < 300; i++) { d *= x / ++ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-9) break; } return s * Math.exp(-x + a * Math.log(x) - lg(a)); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d; for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-9) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - lg(a)) * h;
  }
  /* Standardised precipitation index: gamma fit per calendar month (Thom's estimator) on the reference years. */
  function spi(prec, scale, ref) { // prec: monthly array from January; ref: [firstYearIndex, lastYearIndex]
    const n = prec.length, acc = new Float64Array(n).fill(NaN), out = new Float64Array(n).fill(NaN);
    for (let t = scale - 1; t < n; t++) { let s = 0; for (let k = 0; k < scale; k++) s += prec[t - k]; acc[t] = s; }
    for (let m = 0; m < 12; m++) {
      const v = []; let z = 0;
      for (let y = ref[0]; y <= ref[1]; y++) { const a = acc[y * 12 + m]; if (ok(a)) a > 0 ? v.push(a) : z++; }
      if (v.length < 20) continue;
      const mu = mean(v), A = Math.log(mu) - mean(v.map(Math.log)), al = (1 + Math.sqrt(1 + 4 * A / 3)) / (4 * A), be = mu / al, q = z / (z + v.length);
      for (let t = m; t < n; t += 12) if (ok(acc[t])) out[t] = Math.max(-3.5, Math.min(3.5, pinv(Math.min(.99977, Math.max(.00023, q + (1 - q) * gammp(al, acc[t] / be))))));
    }
    return out;
  }
  /* GEV by L-moments (Hosking); level(T) = T-year return level, prob(x) = yearly exceedance probability. */
  function gev(a) {
    const x = clean(a).sort((p, q) => p - q), n = x.length; if (n < 20) return null;
    let b0 = 0, b1 = 0, b2 = 0; x.forEach((v, i) => { b0 += v; b1 += v * i / (n - 1); b2 += v * i * (i - 1) / ((n - 1) * (n - 2)); }); b0 /= n; b1 /= n; b2 /= n;
    const l2 = 2 * b1 - b0, t3 = (6 * b2 - 6 * b1 + b0) / l2, c = 2 / (3 + t3) - Math.LN2 / Math.log(3), k = 7.859 * c + 2.9554 * c * c, G = Math.exp(lg(1 + k));
    const s = l2 * k / ((1 - 2 ** -k) * G), u = b0 - s * (1 - G) / k;
    return { u, s, k, level: T => u + s / k * (1 - (-Math.log(1 - 1 / T)) ** k), prob: v => { const w = 1 - k * (v - u) / s; return w <= 0 ? (k > 0 ? 0 : 1) : 1 - Math.exp(-(w ** (1 / k))); } };
  }
  function eig(M) { // Jacobi eigen-decomposition of a symmetric matrix, sorted by eigenvalue
    const n = M.length, A = M.map(r => Float64Array.from(r)), V = M.map((_, i) => Float64Array.from({ length: n }, (_, j) => +(i === j)));
    for (let sw = 0; sw < 60; sw++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2; if (off < 1e-14) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-15) continue;
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
        for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
        for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
      }
    }
    const o = d3.range(n).sort((i, j) => A[j][j] - A[i][i]);
    return { val: o.map(i => A[i][i]), vec: o.map(i => V.map(r => r[i])) };
  }
  function cluster(D, k) { // Ward's method on a distance matrix (Lance-Williams update); labels ordered by size
    const n = D.length, d = D.map(r => r.map(x => x * x)), C = D.map((_, i) => [i]); let on = d3.range(n);
    while (on.length > k) {
      let best = [Infinity]; for (const i of on) for (const j of on) if (j > i && d[i][j] < best[0]) best = [d[i][j], i, j];
      const [w, i, j] = best, a = C[i].length, b = C[j].length;
      for (const q of on) if (q !== i && q !== j) { const c = C[q].length; d[i][q] = d[q][i] = ((a + c) * d[i][q] + (b + c) * d[j][q] - c * w) / (a + b + c); }
      C[i] = C[i].concat(C[j]); on = on.filter(x => x !== j);
    }
    const L = new Array(n); on.map(i => C[i]).sort((a, b) => b.length - a.length).forEach((c, l) => c.forEach(i => L[i] = l)); return L;
  }
  return { ok, clean, sum, mean, sd, quant, extent, pcdf, pinv, trend, ols, corr, loess, gammp, spi, gev, eig, cluster };
})();
