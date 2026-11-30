// Thème : « auto » (suit l'appareil), « light » ou « dark ». Mémorisé sur l'appareil.
(function () {
  var KEY = 'wx-theme';
  var ICONS = {
    auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
  };
  var EN = document.documentElement.lang === 'en'; // pages anglaises (dossier en/)
  var LABEL = EN ? { auto: 'Auto', light: 'Light', dark: 'Dark' } : { auto: 'Auto', light: 'Clair', dark: 'Sombre' };
  var NEXT = { auto: 'light', light: 'dark', dark: 'auto' };
  // le script tourne : les apparitions au défilement peuvent cacher les blocs en attendant (voir style.css, .js .in)
  document.documentElement.classList.add('js');
  // bandeau d'annonce du site déjà fermé : caché dès l'affichage, sans clignoter (voir common.js)
  try { var bnx = localStorage.getItem('wx-bn-x'); if (bnx) document.documentElement.setAttribute('data-bnx', bnx); } catch (e) { /* navigation privée */ }
  function get() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function apply(t) {
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    var dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', dark ? '#0b0b0e' : '#ffffff');
    var b = document.getElementById('themeBtn');
    if (b) {
      b.innerHTML = ICONS[t] + '<span>' + LABEL[t] + '</span>';
      b.setAttribute('aria-label', EN ? 'Theme: ' + LABEL[t] + '. Change theme' : 'Thème : ' + LABEL[t] + '. Changer de thème');
      b.title = t === 'auto' ? (EN ? 'Follows your device setting' : 'Suit le réglage de ton appareil') : (EN ? LABEL[t] + ' theme' : 'Thème ' + LABEL[t].toLowerCase());
    }
  }
  apply(get());
  document.addEventListener('DOMContentLoaded', function () {
    apply(get());
    var b = document.getElementById('themeBtn');
    if (b) b.addEventListener('click', function () {
      var t = NEXT[get()];
      try { localStorage.setItem(KEY, t); } catch (e) { /* navigation privée */ }
      apply(t);
    });
  });
})();
