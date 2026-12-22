{
  const TABS = [['overview', 'Overview'], ['map', 'Map'], ['station', 'Stations'], ['change', 'Climate change'], ['rain', 'Rain and snow'], ['rivers', 'Rivers'], ['weather', 'Weather'], ['data', 'Data and methods']];
  const nav = $('#tabs'), main = $('#main'); let clean = null, run = 0;
  nav.append(...TABS.map(([k, t]) => h('a', { href: '#' + k, 'data-k': k }, t)));
  const route = () => { const s = decodeURIComponent(location.hash.slice(1)) || 'overview'; const k = s.startsWith('station-') ? 'station' : s; return Views[k] ? [k, k === 'station' ? s.slice(8) : ''] : ['overview', '']; };
  const show = async (keep) => {
    const [k, p] = route(), my = ++run, V = Views[k]; nav.querySelectorAll('a').forEach(a => a.dataset.k === k ? (a.setAttribute('aria-current', 'page'), a.scrollIntoView({ block: 'nearest', inline: 'nearest' })) : a.removeAttribute('aria-current'));
    Tip.hide(); if (!V.need.every(n => need.done?.[n])) main.style.opacity = '.45';
    try {
      const n = [...new Set(['monthly', ...V.need])]; await need(...n); need.done = { ...need.done, ...Object.fromEntries(n.map(x => [x, 1])) }; if (my !== run) return; if (V.need.includes('geo') || NIMH.geo) Geo.init();
      clean?.(); clean = null; clearCards(); main.replaceChildren(); const y = keep ? scrollY : 0; clean = V.render(main, p) || null; document.title = (k === 'overview' ? '' : (k === 'station' ? C.bySlug[State.station].en : TABS.find(t => t[0] === k)[1]) + ' · ') + 'Bulgaria weather record'; scrollTo(0, y);
      $('#asof').textContent = dfmt(new Date(NIMH.monthly.built + 'T00:00Z'));
    } catch (e) { console.error(e); main.replaceChildren(h('p.band.err', `This section could not be shown: ${e.message}`)); }
    main.style.opacity = '';
  };
  addEventListener('hashchange', () => show());
  const theme = () => show(true); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  addEventListener('scroll', Tip.hide, { passive: true }); addEventListener('keydown', e => e.key === 'Escape' && Tip.hide());
  (document.fonts?.ready ?? Promise.resolve()).then(() => show());
}
