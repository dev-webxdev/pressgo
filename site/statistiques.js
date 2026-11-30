// Page « Statistiques » de PressGo : lit GoatCounter (avec la clé de l'admin, gardée dans ce navigateur) et GitHub.
(() => {
  const GC = 'https://pressgo.goatcounter.com/api/v0';
  const GH = 'https://api.github.com/repos/dev-webxdev/pressgo/releases?per_page=100';
  const KEY = 'wx-gc-key';
  const START = '2026-11-01';
  const INTENTS = { iphone: 'Photos iPhone → JPG', mail: 'Photo trop lourde', pdf: 'Un seul PDF', other: 'Changer le format' };
  const HOW = { zip: 'Tout dans un seul fichier', each: 'Chaque image à part', pdf: 'PDF', une: 'Une image depuis la liste' };
  const $ = (s) => document.querySelector(s);
  const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get: () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }, set: (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} } };
  let days = '30', last = null, rt;
  // le graphique est dessiné à la vraie largeur : on le redessine si la fenêtre change de taille
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => last && dailyChart($('#daily'), ...last), 150); });

  function range() {
    const end = new Date();
    const start = days === 'all' ? new Date(START) : new Date(Date.now() - (+days - 1) * 864e5);
    const d = (x) => x.toISOString().slice(0, 10);
    return { start: d(start), end: d(end) };
  }

  async function gc(path, params) {
    const r = await fetch(`${GC}${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${store.get()}`, 'Content-Type': 'application/json' } });
    if (r.status === 401 || r.status === 403) throw new Error('auth');
    if (!r.ok) throw new Error(`GoatCounter : erreur ${r.status}`);
    return r.json();
  }
  async function allHits(rg) {
    const out = []; let exclude = [];
    for (let i = 0; i < 10; i++) {
      const p = { start: rg.start, end: rg.end, limit: 100 };
      if (exclude.length) p.exclude_paths = exclude.join(',');
      const j = await gc('/stats/hits', p);
      const hits = j.hits || [];
      out.push(...hits); exclude.push(...hits.map((h) => h.path_id));
      if (!j.more || !hits.length) break;
    }
    return out;
  }

  // Lecture des chemins envoyés par stats.js
  function analyse(hits) {
    const r = { images: 0, imgSite: 0, imgApp: 0, visits: 0, launches: 0, installs: 0, intent: {}, how: {}, versions: {}, daily: {} };
    for (const h of hits) {
      const p = (h.path || '').split('/').filter(Boolean);
      const count = h.count ?? 0;
      if (p[0] === 'images' && p.length === 4) {
        const n = +p[3] || 0, total = count * n;
        r.images += total; p[2] === 'app' ? (r.imgApp += total) : (r.imgSite += total);
        r.intent[p[1]] = (r.intent[p[1]] || 0) + total;
        for (const s of h.stats || []) r.daily[s.day] = (r.daily[s.day] || 0) + (s.daily || 0) * n;
      } else if (p[0] === 'telechargement') r.how[p[1]] = (r.how[p[1]] || 0) + count;
      else if (p[0] === 'site') r.visits += count;
      else if (p[0] === 'app' || p[0] === 'installation') {
        r.launches += count; if (p[0] === 'installation') r.installs += count;
        r.versions[p[1] || '?'] = (r.versions[p[1] || '?'] || 0) + count;
      }
    }
    return r;
  }

  function hbars(el, map, labels) {
    const rows = Object.entries(map).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...rows.map((x) => x[1]));
    el.innerHTML = rows.length ? rows.map(([k, v]) => `<div class="hbar"><span>${esc(labels[k] || k)}</span><span class="track"><span class="fill" style="width:${(v / max) * 100}%"></span></span><span class="n">${fmt(v)}</span></div>`).join('')
      : '<p class="empty">Pas encore de données sur cette période.</p>';
  }

  function dailyChart(el, daily, rg) {
    const list = [];
    for (let t = new Date(rg.start); t <= new Date(rg.end); t = new Date(+t + 864e5)) { const d = t.toISOString().slice(0, 10); list.push([d, daily[d] || 0]); }
    const W = Math.max(320, Math.round(el.clientWidth || 1000)), H = 220, L = 40, B = 24, max = Math.max(4, ...list.map((x) => x[1]));
    const step = (W - L) / list.length, bw = Math.max(2, step - 2);
    const y = (v) => (H - B) - (v / max) * (H - B - 8);
    const ticks = [0, Math.round(max / 2), max];
    const lbl = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const every = Math.ceil(list.length / Math.max(3, Math.floor(W / 110)));
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Images converties par jour">
      <g class="grid">${ticks.map((v) => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}</g>
      <g class="axis">${ticks.map((v) => `<text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}
      ${list.map(([d], i) => i % every === 0 ? `<text x="${L + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${lbl(d)}</text>` : '').join('')}</g>
      ${list.map(([d, v], i) => { const h = Math.max(v ? 2 : 0, (H - B) - y(v)); return `<rect class="b" data-i="${i}" x="${L + i * step + 1}" y="${(H - B) - h}" width="${bw}" height="${h}" rx="${Math.min(4, bw / 2)}"/>`; }).join('')}
      ${list.map((_, i) => `<rect class="hit" data-i="${i}" x="${L + i * step}" y="0" width="${step}" height="${H - B}" fill="transparent"/>`).join('')}
    </svg><div class="sp-tip" hidden></div>`;
    const tip = el.querySelector('.sp-tip'), svg = el.querySelector('svg');
    svg.addEventListener('mousemove', (e) => {
      const t = e.target.closest('.hit'); el.querySelectorAll('rect.b.on').forEach((r) => r.classList.remove('on'));
      if (!t) { tip.hidden = true; return; }
      const i = +t.dataset.i; el.querySelector(`rect.b[data-i="${i}"]`).classList.add('on');
      const box = svg.getBoundingClientRect(), x = ((L + i * step + step / 2) / W) * box.width;
      tip.textContent = `${lbl(list[i][0])} · ${fmt(list[i][1])} image${list[i][1] > 1 ? 's' : ''}`;
      tip.style.left = x + 'px'; tip.style.top = (y(list[i][1]) / H) * box.height + 'px'; tip.hidden = false;
    });
    svg.addEventListener('mouseleave', () => { tip.hidden = true; el.querySelectorAll('rect.b.on').forEach((r) => r.classList.remove('on')); });
  }

  async function downloads() {
    try {
      const rel = await (await fetch(GH, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' })).json();
      const rows = rel.map((r) => [r.tag_name, (r.assets || []).filter((a) => /setup/i.test(a.name)).reduce((s, a) => s + a.download_count, 0)]);
      $('#tDl').textContent = fmt(rows.reduce((s, r) => s + r[1], 0));
      $('#downloads').innerHTML = rows.map(([v, n]) => `<tr><td>${esc(v)}</td><td>${fmt(n)}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">Aucune version</td></tr>';
    } catch { $('#downloads').innerHTML = '<tr><td colspan="2" class="empty">GitHub ne répond pas.</td></tr>'; }
  }

  async function load() {
    const rg = range();
    $('#updated').textContent = 'Chargement…';
    try {
      const r = analyse(await allHits(rg));
      $('#tImages').textContent = fmt(r.images);
      $('#tImagesS').textContent = `${fmt(r.imgSite)} sur le site · ${fmt(r.imgApp)} dans l'app`;
      $('#tVisits').textContent = fmt(r.visits);
      $('#tLaunch').textContent = fmt(r.launches);
      $('#tLaunchS').textContent = `dont ${fmt(r.installs)} première${r.installs > 1 ? 's' : ''} ouverture${r.installs > 1 ? 's' : ''}`;
      hbars($('#byIntent'), r.intent, INTENTS);
      hbars($('#byHow'), r.how, HOW);
      const v = Object.entries(r.versions).sort((a, b) => b[0].localeCompare(a[0], 'fr', { numeric: true }));
      $('#versions').innerHTML = v.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${fmt(n)}</td></tr>`).join('') || '<tr><td colspan="2" class="empty">Pas encore de lancement</td></tr>';
      last = [r.daily, rg]; dailyChart($('#daily'), r.daily, rg);
      $('#updated').textContent = `Mis à jour à ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (e) {
      if (e.message === 'auth') { store.set(''); showLogin('Cette clé ne marche pas (ou n\'a pas le droit de lire les statistiques).'); return; }
      $('#updated').textContent = e instanceof TypeError ? 'GoatCounter ne répond pas (connexion, ou le compte « pressgo » n’existe pas encore).' : String(e.message || e);
    }
  }

  function showLogin(msg) {
    $('#board').hidden = true; $('#login').hidden = false;
    $('#loginErr').hidden = !msg; $('#loginErr').textContent = msg || '';
    $('#key').focus();
  }
  function showBoard() { $('#login').hidden = true; $('#board').hidden = false; load(); downloads(); }

  $('#loginForm').onsubmit = (e) => { e.preventDefault(); store.set($('#key').value.trim()); $('#key').value = ''; showBoard(); };
  $('#logout').onclick = () => { store.set(''); showLogin(); };
  $('#period').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    days = b.dataset.d; document.querySelectorAll('#period button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); load();
  };
  store.get() ? showBoard() : showLogin();
})();
