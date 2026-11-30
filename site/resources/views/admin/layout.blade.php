<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>@yield('title', 'Admin') — PressGo</title>
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap">
<style>
  /* Espace admin : même présentation que celui de MediaManager (fond noir, Inter), aux couleurs de PressGo (violet) */
  :root {
    --bg: #000; --card: #141414; --card2: #1c1c1c; --line: #2a2a2a;
    --text: #f2f2f2; --muted: #9a9a9a; --faint: #6f6f6f;
    --accent: #8b5cf6; --accent-d: #6d28d9; --accent-soft: rgba(139, 92, 246, .18);
    --ok: #3fcf6e; --radius: 8px;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--bg); color: var(--text); }
  body { font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; font-size: 15px; line-height: 1.5; }
  body::before { content: ""; position: fixed; inset: -30% -20% auto; height: 60%; pointer-events: none; z-index: -1;
    background: radial-gradient(closest-side, rgba(139,92,246,.16), transparent 72%); }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 24px 16px 64px; }
  a { color: inherit; }
  button, select, input, textarea { font: inherit; }
  form { margin: 0; }
  .btn { font-weight: 700; cursor: pointer; background: var(--accent); color: #fff; border: 0; border-radius: 4px; padding: 9px 18px; text-decoration: none; display: inline-flex; align-items: center; gap: 6px; }
  .btn:hover { background: var(--accent-d); }
  .btn.ghost { background: rgba(255,255,255,.08); color: #ddd; }
  .btn.ghost:hover { background: rgba(255,255,255,.15); color: #fff; }
  .btn.sm { padding: 6px 12px; font-size: 13px; }
  .input { background: #222; color: #fff; border: 1px solid transparent; border-radius: 4px; padding: 10px 12px; outline: 0; width: 100%; }
  .input:focus { border-color: #fff; }
  .brand { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 900; font-size: 20px; letter-spacing: -.03em; }
  .brand img { width: 32px; height: 32px; border-radius: 7px; }
  .brand b { color: var(--accent); font-weight: 900; }
  .badge { font-size: 11px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--accent); background: var(--accent-soft); padding: 3px 8px; border-radius: 4px; }
  /* fenêtre de confirmation (remplace la fenêtre grise du navigateur) */
  .mm-overlay { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 20px; background: rgba(0,0,0,.72); animation: mm-fade .15s ease; }
  .mm-modal { width: min(440px, 100%); background: #181818; border-radius: 10px; box-shadow: 0 30px 90px rgba(0,0,0,.9), 0 0 0 1px rgba(255,255,255,.06); padding: 24px 24px 20px; animation: mm-rise .2s cubic-bezier(.2,.8,.2,1); }
  .mm-modal .mm-ic { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); margin-bottom: 14px; }
  .mm-modal .mm-ic svg { width: 22px; height: 22px; }
  .mm-modal h3 { margin: 0 0 6px; font-size: 20px; font-weight: 800; letter-spacing: -.02em; }
  .mm-modal p { margin: 0 0 20px; color: #bdbdbd; font-size: 14.5px; }
  .mm-modal .mm-acts { display: flex; justify-content: flex-end; gap: 8px; }
  @keyframes mm-fade { from { opacity: 0; } }
  @keyframes mm-rise { from { opacity: 0; transform: translateY(10px) scale(.98); } }
  /* notification après une action */
  .mm-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 60; display: flex; align-items: center; gap: 10px;
    background: #242424; border-left: 4px solid var(--ok); border-radius: 6px; padding: 12px 16px; box-shadow: 0 16px 40px rgba(0,0,0,.7); font-size: 14px; font-weight: 600;
    animation: mm-rise .25s cubic-bezier(.2,.8,.2,1); transition: opacity .3s, transform .3s; }
  .mm-toast.err { border-left-color: var(--accent); }
  .mm-toast svg { width: 18px; height: 18px; color: var(--ok); flex: none; }
  .mm-toast.err svg { color: var(--accent); }
  .mm-toast.out { opacity: 0; transform: translate(-50%, 10px); }
  /* menu de l'espace admin */
  .nav { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 22px; }
  .nav .links { display: flex; gap: 2px; background: var(--card); border-radius: 6px; padding: 3px; overflow-x: auto; scrollbar-width: none; max-width: 100%; }
  .nav .links::-webkit-scrollbar { display: none; }
  .nav .links a { flex: none; color: #aaa; font-weight: 700; font-size: 13.5px; padding: 7px 12px; border-radius: 4px; text-decoration: none; display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
  .nav .links a:hover { color: #fff; background: rgba(255,255,255,.06); }
  .nav .links a.on { background: #fff; color: #000; }
  .pill { min-width: 19px; height: 19px; padding: 0 6px; border-radius: 10px; background: var(--accent); color: #fff; font-size: 11.5px; font-weight: 800; display: inline-grid; place-items: center; font-variant-numeric: tabular-nums; }
  .pill.grey { background: #3a3a3a; }
  .nav .sp { flex: 1; }
  @media (max-width: 760px) { .nav { gap: 10px; } .nav .links { order: 3; width: 100%; } }
  /* éléments communs des pages */
  .top { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
  .top h1 { margin: 0; font-size: 28px; font-weight: 900; letter-spacing: -.03em; }
  .sp { flex: 1; }
  .seg { display: inline-flex; background: var(--card2); border-radius: 5px; padding: 3px; gap: 2px; flex-wrap: wrap; }
  .seg a { color: #aaa; font-weight: 700; font-size: 13.5px; padding: 6px 12px; border-radius: 3px; text-decoration: none; }
  .seg a.on { background: #fff; color: #000; }
  .lead { color: var(--muted); margin: 0 0 18px; font-size: 14px; }
  .eyebrow { font-size: 12px; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; color: var(--accent); margin: 36px 0 6px; }
  h2 { font-size: 24px; font-weight: 900; letter-spacing: -.03em; margin: 0 0 14px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
  .tile { background: var(--card); border-radius: var(--radius); padding: 16px 18px; text-decoration: none; display: block; }
  a.tile:hover { background: #1a1a1a; }
  .tile.main { background: linear-gradient(160deg, rgba(139,92,246,.22), var(--card) 60%); box-shadow: inset 0 0 0 1px rgba(139,92,246,.35); }
  .tile .label { color: var(--muted); font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
  .tile .value { font-size: 42px; font-weight: 900; letter-spacing: -.05em; line-height: 1.05; margin: 8px 0 4px; font-variant-numeric: tabular-nums; }
  .tile.main .value { color: var(--accent); }
  .tile .hint { color: var(--muted); font-size: 12.5px; }
  .card { background: var(--card); border-radius: var(--radius); padding: 18px; margin-top: 10px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  @media (max-width: 760px) { .cols { grid-template-columns: 1fr; } }
  .card h3 { margin: 0 0 12px; font-size: 12px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--muted); }
  .rows { display: flex; flex-direction: column; gap: 8px; }
  .row { display: grid; grid-template-columns: minmax(80px, 140px) 1fr 52px; align-items: center; gap: 10px; font-size: 13.5px; }
  .row .k { color: #ddd; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .track { background: var(--card2); border-radius: 4px; height: 18px; overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--accent); border-radius: 4px; min-width: 2px; }
  .row.white .track i { background: #e5e5e5; }
  .row .n { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; }
  .empty { color: var(--faint); font-size: 13.5px; padding: 6px 0; }
  .note { color: var(--faint); font-size: 12.5px; margin-top: 10px; }
  .errbox { background: var(--card); border: 1px solid rgba(139,92,246,.45); border-radius: var(--radius); padding: 16px 18px; color: #ddd6fe; }
  .zero { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; color: var(--muted); font-size: 13px; margin-bottom: 12px; }
  .more { color: var(--accent); font-weight: 700; font-size: 13.5px; text-decoration: none; }
  .more:hover { text-decoration: underline; }
  @media (max-width: 560px) { .tile .value { font-size: 34px; } .row { grid-template-columns: 90px 1fr 44px; } .top h1 { font-size: 24px; } }
  @yield('style')
</style>
</head>
<body>
<div class="wrap">
@auth
  @php
    $navItems = [
      ['admin.dashboard', 'Tableau de bord', null, 'admin.dashboard'],
      ['admin.stats', 'Statistiques', null, 'admin.stats'],
      ['admin.messages', 'Messages', $navNewMessages ?? 0, 'admin.messages*'],
      ['admin.bugs', 'Bugs', $navOpenBugs ?? null, 'admin.bugs*'],
      ['admin.content', 'Contenu du site', null, 'admin.content*'],
    ];
  @endphp
  <header class="nav">
    <a class="brand" href="{{ route('admin.dashboard') }}"><img src="/icon.svg" alt=""><span>Press<b>Go</b></span></a>
    <span class="badge">Admin</span>
    <span class="sp"></span>
    <a class="btn ghost sm" href="/" target="_blank" rel="noopener">Voir le site</a>
    <form method="POST" action="{{ route('admin.logout') }}" data-confirm-title="Se déconnecter ?" data-confirm-ok="Se déconnecter" data-confirm="Tu devras retaper ton e-mail et ton mot de passe pour revenir.">@csrf<button class="btn ghost sm" type="submit">Se déconnecter</button></form>
    <nav class="links" aria-label="Menu de l'espace admin">
      @foreach ($navItems as [$route, $label, $count, $pattern])
        <a href="{{ route($route) }}" class="{{ request()->routeIs($pattern) ? 'on' : '' }}">{{ $label }}@if ($count)<span class="pill {{ $route === 'admin.bugs' ? 'grey' : '' }}" title="{{ $route === 'admin.bugs' ? 'bugs ouverts' : 'messages nouveaux' }}">{{ $count }}</span>@endif</a>
      @endforeach
    </nav>
  </header>
@endauth
@yield('content')
</div>

@if (session('ok') || session('erreur'))
  <div class="mm-toast {{ session('erreur') ? 'err' : '' }}" role="status" id="mm-toast">
    @if (session('erreur'))
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/><circle cx="12" cy="12" r="10"/></svg>
    @else
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>
    @endif
    <span>{{ session('erreur') ?: session('ok') }}</span>
  </div>
@endif

<script>
// Confirmation au style du site : un formulaire avec data-confirm="…" demande d'abord (titre : data-confirm-title, bouton : data-confirm-ok)
(function () {
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.dataset.confirm || f.dataset.confirmed) return;
    e.preventDefault();
    var o = document.createElement('div');
    o.className = 'mm-overlay';
    o.innerHTML = '<div class="mm-modal" role="dialog" aria-modal="true">' +
      '<div class="mm-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></div>' +
      '<h3></h3><p></p><div class="mm-acts"><button type="button" class="btn ghost" data-a="non">Annuler</button><button type="button" class="btn" data-a="oui"></button></div></div>';
    o.querySelector('h3').textContent = f.dataset.confirmTitle || 'Confirmer';
    o.querySelector('p').textContent = f.dataset.confirm;
    o.querySelector('[data-a="oui"]').textContent = f.dataset.confirmOk || 'Continuer';
    var before = document.activeElement;
    var close = function () { document.removeEventListener('keydown', key); o.remove(); if (before) before.focus(); };
    var key = function (ev) {
      if (ev.key === 'Escape') close();
      if (ev.key === 'Tab') { // le clavier reste dans la fenêtre
        var b = o.querySelectorAll('button'); var first = b[0], last = b[b.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      }
    };
    o.addEventListener('mousedown', function (ev) { if (ev.target === o) close(); });
    o.querySelector('[data-a="non"]').onclick = close;
    o.querySelector('[data-a="oui"]').onclick = function () { f.dataset.confirmed = '1'; close(); f.submit(); };
    document.addEventListener('keydown', key);
    document.body.appendChild(o);
    o.querySelector('[data-a="oui"]').focus();
  });
  // la notification disparaît toute seule
  var t = document.getElementById('mm-toast');
  if (t) setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 350); }, 3500);
})();
</script>
</body>
</html>
