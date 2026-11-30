// Langue du site : français (pages à la racine) ou anglais (pages du dossier en/).
// Chargé tout en haut de chaque page, avant l'affichage : on passe tout de suite sur la bonne langue, sans clignoter.
//   - choix mémorisé sur l'appareil (bouton FR / EN de l'en-tête) ;
//   - sinon la langue de l'appareil : fr… → français, toute autre langue → anglais.
// Les robots (Google…) ne sont jamais redirigés : chaque langue garde son adresse (balises hreflang dans les pages).
(function () {
  var KEY = 'wx-lang';
  var cur = document.documentElement.lang === 'en' ? 'en' : 'fr';
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(l) { try { localStorage.setItem(KEY, l); } catch (e) { /* navigation privée */ } }

  /** Adresse de la même page dans l'autre langue (relative : marche aussi dans l'app Windows). */
  function other(l) {
    var file = location.pathname.split('/').pop(); // « », « index.html » ou « contact.html »
    return (l === 'en' ? 'en/' : '../') + file + location.search + location.hash;
  }

  var want = saved();
  if (want !== 'fr' && want !== 'en') {
    if (/bot|crawl|spider|slurp|lighthouse|preview/i.test(navigator.userAgent || '')) want = cur;
    else want = /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
  }
  // « /en » sans barre finale est redirigé par le site vers « /en/ » : rien à faire ici
  if (want !== cur && !(cur === 'en' && !/\/en\/[^/]*$/.test(location.pathname))) {
    location.replace(other(want));
    return;
  }

  // bouton FR / EN : le choix est gardé, puis on ouvre la même page dans l'autre langue
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-lang]');
    if (!a) return;
    e.preventDefault();
    save(a.getAttribute('data-lang'));
    location.href = other(a.getAttribute('data-lang'));
  });
})();
