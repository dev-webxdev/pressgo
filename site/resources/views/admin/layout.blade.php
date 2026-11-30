<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>@yield('title', 'Admin') — PressGo</title>
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<style>
  /* Espace admin : fond clair, cartes blanches, accent violet → rose */
  :root {
    --txt: #111; --txt2: #666; --txt3: #a1a1a1; --line: #ebebeb; --line2: #d4d4d4;
    --bg: #fafafa; --card: #fff; --acc: #7c5cff; --acc2: #ec4899; --acc-soft: #f3f0ff;
    --ok: #16a34a; --err: #dc2626; --grad: linear-gradient(135deg, var(--acc), var(--acc2));
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { background: var(--bg); color: var(--txt); font: 400 14px/1.55 Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  a { color: inherit; text-decoration: none; }
  button, select, input, textarea { font: inherit; color: inherit; }
  button { cursor: pointer; }
  form { margin: 0; }
  svg.i { width: 16px; height: 16px; flex: none; }

  /* ───── structure : menu à gauche, page à droite ───── */
  .app { display: grid; grid-template-columns: 236px minmax(0, 1fr); min-height: 100vh; }
  .side { background: #fff; border-right: 1px solid var(--line); padding: 16px 12px; display: flex; flex-direction: column; gap: 2px; position: sticky; top: 0; height: 100vh; }
  .logo { display: flex; align-items: center; gap: 9px; font-weight: 600; font-size: 15px; padding: 4px 8px 16px; }
  .logo img { width: 24px; height: 24px; border-radius: 6px; }
  .logo em { font-style: normal; font-size: 10.5px; font-weight: 600; color: var(--acc); background: var(--acc-soft); border-radius: 5px; padding: 1px 6px; }
  .nav { display: flex; align-items: center; gap: 10px; padding: 8px 10px; white-space: nowrap; border-radius: 9px; color: var(--txt2); font-weight: 500; transition: background .15s, color .15s; }
  .nav:hover { background: var(--bg); color: var(--txt); }
  .nav.on { background: var(--bg); color: var(--txt); box-shadow: inset 0 0 0 1px var(--line); }
  .nb { margin-left: auto; font-size: 11px; font-weight: 600; color: #fff; background: var(--grad); border-radius: 999px; padding: 0 7px; line-height: 18px; font-variant-numeric: tabular-nums; }
  .side .bas { margin-top: auto; border-top: 1px solid var(--line); padding-top: 10px; display: grid; gap: 2px; }
  .side .bas a, .side .bas button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; color: var(--txt2); font-size: 13px; border-radius: 8px; background: none; border: 0; text-align: left; }
  .side .bas a:hover, .side .bas button:hover { background: var(--bg); color: var(--txt); }
  main { padding: 24px 32px 56px; max-width: 1100px; width: 100%; animation: apparait .35s ease; }
  @keyframes apparait { from { opacity: 0; transform: translateY(6px); } }

  /* ───── éléments communs ───── */
  .tete { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
  .tete h1 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -.02em; }
  .sp { flex: 1; }
  .btn { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 14px; border-radius: 9px; font-weight: 500; font-size: 13px; background: #111; color: #fff; border: 1px solid #111; white-space: nowrap; transition: opacity .15s, border-color .15s; }
  .btn:hover { opacity: .88; }
  .btn.l { background: #fff; color: var(--txt); border-color: var(--line); }
  .btn.l:hover { opacity: 1; border-color: var(--line2); }
  .btn.sm { height: 28px; padding: 0 10px; font-size: 12.5px; border-radius: 8px; }
  .btn.dgr { color: var(--err); }
  .carte { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; margin-top: 12px; }
  .carte h2 { margin: 0; font-size: 14px; font-weight: 600; }
  .s { font-size: 12.5px; color: var(--txt3); }
  .note { color: var(--txt3); font-size: 12px; margin-top: 10px; line-height: 1.5; }
  .vide { color: var(--txt3); font-size: 13px; padding: 8px 0; }
  .errbox { background: #fff; border: 1px solid #fecaca; color: #991b1b; border-radius: 12px; padding: 12px 14px; font-size: 13px; margin-top: 12px; }
  .seg { display: inline-flex; background: #fff; border: 1px solid var(--line); border-radius: 9px; padding: 3px; gap: 2px; }
  .seg a, .seg button { padding: 4px 10px; border-radius: 6px; font-size: 12.5px; color: var(--txt2); font-weight: 500; border: 0; background: none; line-height: 1.5; }
  .seg a:hover, .seg button:hover { color: var(--txt); }
  .seg .on, .seg .on:hover { background: #111; color: #fff; }
  .input { width: 100%; border: 1px solid var(--line); border-radius: 9px; padding: 8px 11px; background: #fff; outline: 0; transition: border-color .15s; }
  .input:focus { border-color: #111; }
  textarea.input { resize: vertical; min-height: 70px; }

  /* ───── menu « ⋯ » ───── */
  .plus { position: relative; }
  .plus > summary { list-style: none; width: 32px; height: 32px; border-radius: 9px; border: 1px solid var(--line); background: #fff; display: grid; place-items: center; cursor: pointer; color: var(--txt2); }
  .plus > summary::-webkit-details-marker { display: none; }
  .plus > summary:hover, .plus[open] > summary { border-color: var(--line2); color: var(--txt); }
  .plus .menu { position: absolute; right: 0; top: 38px; background: #fff; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 30px -12px rgba(0,0,0,.25); padding: 6px; width: 290px; z-index: 20; animation: apparait .2s ease; }
  .menu .grp { padding: 4px 0; border-top: 1px solid var(--line); }
  .menu .grp:first-child { border-top: 0; }
  .menu .gt { font-size: 11px; font-weight: 600; color: var(--txt3); text-transform: uppercase; letter-spacing: .06em; padding: 6px 10px 0; }
  .menu .info { display: block; color: var(--txt3); font-size: 11.5px; padding: 0 10px 2px; }
  .menu button { display: block; width: 100%; text-align: left; padding: 7px 10px; border-radius: 7px; font-size: 13px; background: none; border: 0; }
  .menu button:hover { background: var(--bg); }
  .menu button small { display: block; color: var(--txt3); font-size: 11.5px; }

  /* ───── fenêtre de confirmation ───── */
  .mm-overlay { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 20px; background: rgba(17,17,17,.35); backdrop-filter: blur(2px); animation: mm-fade .15s ease; }
  .mm-modal { width: min(420px, 100%); background: #fff; border-radius: 14px; box-shadow: 0 30px 80px -20px rgba(0,0,0,.35), 0 0 0 1px var(--line); padding: 22px 22px 18px; animation: mm-rise .2s cubic-bezier(.2,.8,.2,1); }
  .mm-modal .mm-ic { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; background: var(--acc-soft); color: var(--acc); margin-bottom: 12px; }
  .mm-modal .mm-ic svg { width: 19px; height: 19px; }
  .mm-modal h3 { margin: 0 0 6px; font-size: 16px; font-weight: 600; letter-spacing: -.01em; }
  .mm-modal p { margin: 0 0 18px; color: var(--txt2); font-size: 13.5px; }
  .mm-modal .mm-acts { display: flex; justify-content: flex-end; gap: 8px; }
  @keyframes mm-fade { from { opacity: 0; } }
  @keyframes mm-rise { from { opacity: 0; transform: translateY(10px) scale(.98); } }
  /* notification après une action */
  .mm-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 60; display: flex; align-items: center; gap: 9px; background: #111; color: #fff; border-radius: 10px; padding: 10px 14px; box-shadow: 0 16px 40px -12px rgba(0,0,0,.45); font-size: 13px; font-weight: 500; animation: mm-rise .25s cubic-bezier(.2,.8,.2,1); transition: opacity .3s, transform .3s; max-width: calc(100% - 32px); }
  .mm-toast svg { width: 16px; height: 16px; color: #4ade80; flex: none; }
  .mm-toast.err svg { color: #f472b6; }
  .mm-toast.out { opacity: 0; transform: translate(-50%, 10px); }

  /* ───── téléphone : le menu passe en haut ───── */
  @media (max-width: 900px) {
    .app { grid-template-columns: 1fr; }
    .side { position: sticky; top: 0; z-index: 30; height: auto; flex-direction: row; align-items: center; gap: 4px; padding: 8px 12px; border-right: 0; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
    .side::-webkit-scrollbar { display: none; }
    .logo { padding: 4px 8px 4px 0; }
    .logo span, .logo em { display: none; }
    .nav { padding: 6px 9px; font-size: 13px; }
    .nav svg { display: none; }
    .side .bas { margin: 0 0 0 auto; border: 0; padding: 0; display: flex; }
    .side .bas a, .side .bas button { padding: 6px 8px; font-size: 12.5px; white-space: nowrap; }
    .side .bas .txt { display: none; }
    main { padding: 18px 16px 48px; }
  }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
  @yield('style')
</style>
</head>
<body>
@auth
<div class="app">
  <aside class="side">
    <a class="logo" href="{{ route('admin.dashboard') }}"><img src="/icon.svg" alt=""><span>PressGo</span> <em>admin</em></a>
    <a class="nav {{ request()->routeIs('admin.dashboard') ? 'on' : '' }}" href="{{ route('admin.dashboard') }}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19V10M10 19V5M16 19v-7M22 19H2"/></svg>Vue d'ensemble</a>
    <a class="nav {{ request()->routeIs('admin.inbox', 'admin.messages.*') ? 'on' : '' }}" href="{{ route('admin.inbox') }}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z"/></svg>Boîte de réception @if (! empty($navInbox))<span class="nb" title="messages pas encore lus et bugs ouverts">{{ $navInbox }}</span>@endif</a>
    <a class="nav {{ request()->routeIs('admin.content*') ? 'on' : '' }}" href="{{ route('admin.content') }}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h10M4 18h16"/></svg>Contenu du site</a>
    <div class="bas">
      <a href="/" target="_blank" rel="noopener"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>Voir le site</a>
      <form method="POST" action="{{ route('admin.logout') }}" data-confirm-title="Se déconnecter ?" data-confirm-ok="Se déconnecter" data-confirm="Tu devras retaper ton e-mail et ton mot de passe pour revenir.">@csrf<button type="submit"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg><span class="txt">Se déconnecter</span></button></form>
    </div>
  </aside>
  <main>
@yield('content')
  </main>
</div>
@else
@yield('content')
@endauth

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
(function () {
  // Confirmation au style du site : un formulaire avec data-confirm="…" demande d'abord (titre : data-confirm-title, bouton : data-confirm-ok)
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.dataset.confirm || f.dataset.confirmed) return;
    e.preventDefault();
    var o = document.createElement('div');
    o.className = 'mm-overlay';
    o.innerHTML = '<div class="mm-modal" role="dialog" aria-modal="true">' +
      '<div class="mm-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></div>' +
      '<h3></h3><p></p><div class="mm-acts"><button type="button" class="btn l" data-a="non">Annuler</button><button type="button" class="btn" data-a="oui"></button></div></div>';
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
  // menu « ⋯ » : se ferme en cliquant ailleurs ou avec Échap
  document.addEventListener('click', function (e) {
    document.querySelectorAll('details.plus[open]').forEach(function (d) { if (!d.contains(e.target)) d.removeAttribute('open'); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') document.querySelectorAll('details.plus[open]').forEach(function (d) { d.removeAttribute('open'); });
  });
  // onglets : [data-tabs] contient des boutons [data-tab] qui montrent le panneau [data-panel] du même nom
  document.querySelectorAll('[data-tabs]').forEach(function (box) {
    var group = box.dataset.tabs;
    box.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        box.querySelectorAll('[data-tab]').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
        document.querySelectorAll('[data-panel^="' + group + ':"]').forEach(function (p) { p.hidden = p.dataset.panel !== group + ':' + b.dataset.tab; });
      });
    });
  });
  // la notification disparaît toute seule
  var t = document.getElementById('mm-toast');
  if (t) setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 350); }, 3500);
})();
</script>
</body>
</html>
