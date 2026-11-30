@extends('admin.layout')

@section('title', 'Contenu du site')

@section('style')
  .carte > h2 { margin-bottom: 2px; }
  .carte > .s { margin-bottom: 14px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 760px) { .two { grid-template-columns: 1fr; } }
  .stack { display: grid; gap: 12px; }
  label.champ { display: grid; gap: 5px; font-size: 12.5px; font-weight: 500; color: var(--txt2); }
  label.champ small { color: var(--txt3); font-weight: 400; }
  .switch { display: inline-flex; align-items: center; gap: 9px; font-weight: 500; cursor: pointer; margin-bottom: 12px; font-size: 13.5px; }
  .switch input { width: 16px; height: 16px; accent-color: var(--acc); }
  .radios { display: inline-flex; background: #fff; border: 1px solid var(--line); border-radius: 9px; padding: 3px; gap: 2px; justify-self: start; }
  .radios label { display: inline-flex; align-items: center; gap: 7px; padding: 4px 10px; border-radius: 6px; font-size: 12.5px; color: var(--txt2); cursor: pointer; font-weight: 500; }
  .radios input { position: absolute; opacity: 0; pointer-events: none; }
  .radios label:has(input:checked) { background: #111; color: #fff; }
  .radios label:has(input:focus-visible) { outline: 2px solid var(--acc); }
  .preview { margin-top: 12px; border-radius: 9px; padding: 9px 14px; font-size: 13px; font-weight: 500; text-align: center; transition: background .2s; }
  .preview.info { background: #7c3aed; color: #fff; }
  .preview.warning { background: #f5a524; color: #111; }
  /* FAQ */
  .faqi { border: 1px solid var(--line); border-radius: 10px; background: #fff; transition: border-color .2s, box-shadow .2s; animation: apparait .25s ease; }
  .faqi:hover { border-color: var(--line2); }
  .faqi.open { border-color: var(--line2); box-shadow: 0 6px 18px -12px rgba(0,0,0,.25); }
  .faq-head { display: flex; align-items: center; gap: 6px; padding: 8px 8px 8px 12px; font-size: 13px; }
  .faq-head .num { color: var(--txt3); font-size: 12px; font-weight: 500; white-space: nowrap; }
  .faq-head .qt { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .faqi.open .faq-head { border-bottom: 1px solid var(--line); }
  .faq-body { padding: 12px; display: grid; gap: 10px; }
  .faqi:not(.open) .faq-body { display: none; }
  .ib { background: none; border: 0; color: var(--txt3); border-radius: 7px; height: 28px; min-width: 28px; padding: 0 6px; display: inline-grid; place-items: center; font-size: 12.5px; font-weight: 500; }
  .ib:hover { background: var(--bg); color: var(--txt); }
  .ib.del:hover { color: var(--err); background: #fef2f2; }
  .ib:disabled { opacity: .3; cursor: default; background: none; }
  .hint-c { color: var(--txt3); font-size: 12px; }
  .errs { background: #fff; border: 1px solid #fecaca; border-radius: 12px; padding: 12px 14px; color: #991b1b; margin-bottom: 12px; font-size: 13px; }
  .errs ul { margin: 4px 0 0; padding-left: 18px; }
  .save { position: sticky; bottom: 0; display: flex; gap: 8px; justify-content: flex-end; padding: 14px 0 4px; background: linear-gradient(rgba(250,250,250,0), var(--bg) 40%); }
@endsection

@section('content')
<div class="tete">
  <h1>Contenu du site</h1>
  <span class="sp"></span>
  <a class="btn l" href="{{ route('admin.content') }}">Annuler</a>
  <button class="btn" type="submit" form="content-form">Enregistrer</button>
</div>

@if ($errors->any())
  <div class="errs">Quelque chose ne va pas :<ul>@foreach ($errors->all() as $e)<li>{{ $e }}</li>@endforeach</ul></div>
@endif

<form method="POST" action="{{ route('admin.content.update') }}" id="content-form" @if ($errors->any()) data-errors @endif>
  @csrf @method('PUT')

  {{-- ───────── Bandeau d'annonce ───────── --}}
  <div class="carte" style="margin-top:0">
    <h2>Bandeau d'annonce</h2>
    <div class="s">Une bande en haut des pages du site (convertisseur et « Nous écrire »), pour annoncer une nouvelle version ou prévenir d'un souci. Les visiteurs peuvent la fermer. L'app Windows ne l'affiche pas.</div>
    @php $b = old('banner', $banner); @endphp
    <label class="switch"><input type="hidden" name="banner[on]" value="0"><input type="checkbox" name="banner[on]" value="1" {{ ! empty($b['on']) ? 'checked' : '' }}> Afficher le bandeau</label>
    <div class="stack">
      <div class="radios" role="radiogroup" aria-label="Couleur du bandeau">
        <label><input type="radio" name="banner[style]" value="info" {{ ($b['style'] ?? 'info') === 'info' ? 'checked' : '' }}> Information (violet)</label>
        <label><input type="radio" name="banner[style]" value="warning" {{ ($b['style'] ?? '') === 'warning' ? 'checked' : '' }}> Attention (orange)</label>
      </div>
      <label class="champ">Texte<input class="input" name="banner[text]" maxlength="300" value="{{ $b['text'] ?? '' }}" placeholder="L'app Windows 1.2 est sortie : elle allège aussi les PDF"></label>
      <label class="champ">Lien <small>facultatif, adresse complète (https://…). Le bandeau devient cliquable.</small><input class="input" type="url" name="banner[link]" maxlength="300" value="{{ $b['link'] ?? '' }}" placeholder="https://…"></label>
    </div>
    <div class="preview {{ ($b['style'] ?? 'info') === 'warning' ? 'warning' : 'info' }}" id="bn-preview">{{ ($b['text'] ?? '') ?: 'Aperçu du bandeau' }}</div>
  </div>

  {{-- ───────── Titre de l'accueil ───────── --}}
  <div class="carte">
    <h2>Titre de l'accueil</h2>
    <div class="s">Le grand titre en haut du convertisseur et la phrase en dessous. La fin du titre (facultative) s'affiche en violet.</div>
    @php $h = old('hero', $hero); @endphp
    <div class="stack">
      <div class="two">
        <label class="champ">Titre<input class="input" name="hero[title]" maxlength="120" required value="{{ $h['title'] ?? '' }}"></label>
        <label class="champ">Fin du titre, en couleur <small>facultatif</small><input class="input" name="hero[title_em]" maxlength="120" value="{{ $h['title_em'] ?? '' }}"></label>
      </div>
      <label class="champ">Sous-titre<textarea class="input" name="hero[lead]" maxlength="400" required rows="2">{{ $h['lead'] ?? '' }}</textarea></label>
    </div>
  </div>

  {{-- ───────── FAQ ───────── --}}
  <div class="carte">
    <h2>Questions fréquentes</h2>
    <div class="s">Les questions en bas du convertisseur, dans l'ordre affiché. Dans une réponse, tu peux mettre un mot en gras avec &lt;strong&gt;mot&lt;/strong&gt; et un lien avec &lt;a href="https://…"&gt;texte&lt;/a&gt;. Une ligne vide commence un nouveau paragraphe.</div>
    <div class="stack" id="faq-list" style="gap:6px">
      @foreach (old('faq', $faq) as $f)
        @include('admin._faq_item', ['i' => $loop->index, 'f' => $f])
      @endforeach
    </div>
    <div style="margin-top:10px"><button type="button" class="btn l sm" id="faq-add">+ Ajouter une question</button></div>
    <template id="faq-tpl">@include('admin._faq_item', ['i' => '__I__', 'f' => []])</template>
  </div>

  <div class="save">
    <a class="btn l" href="{{ route('admin.content') }}">Annuler les changements</a>
    <button class="btn" type="submit">Enregistrer</button>
  </div>
</form>

<script>
(function () {
  var form = document.getElementById('content-form');
  var list = document.getElementById('faq-list');
  var tpl = document.getElementById('faq-tpl');
  // numérote les questions dans l'ordre de la page (c'est l'ordre enregistré)
  function renumber() {
    var items = list.querySelectorAll('.faqi');
    items.forEach(function (it, n) {
      it.querySelector('.num').textContent = (n + 1) + '.';
      it.querySelectorAll('[name^="faq["]').forEach(function (el) { el.name = el.name.replace(/^faq\[[^\]]*\]/, 'faq[' + n + ']'); });
      it.querySelector('[data-a="up"]').disabled = n === 0;
      it.querySelector('[data-a="down"]').disabled = n === items.length - 1;
    });
  }
  function toggle(it, open) {
    it.classList.toggle('open', open);
    var b = it.querySelector('[data-a="edit"]');
    b.textContent = open ? 'Fermer' : 'Modifier';
    b.setAttribute('aria-expanded', open);
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var it = b.closest('.faqi');
    if (b.dataset.a === 'up' && it.previousElementSibling) list.insertBefore(it, it.previousElementSibling);
    if (b.dataset.a === 'down' && it.nextElementSibling) list.insertBefore(it.nextElementSibling, it);
    if (b.dataset.a === 'edit') toggle(it, !it.classList.contains('open'));
    // rien n'est perdu avant « Enregistrer » : « Annuler » remet tout comme avant
    if (b.dataset.a === 'del') it.remove();
    renumber();
  });
  // le titre replié suit ce qui est tapé
  list.addEventListener('input', function (e) {
    if (/\[q\]$/.test(e.target.name)) e.target.closest('.faqi').querySelector('.qt').textContent = e.target.value;
  });
  document.getElementById('faq-add').onclick = function () {
    var div = document.createElement('div');
    div.innerHTML = tpl.innerHTML.trim();
    var it = div.firstElementChild;
    list.appendChild(it);
    toggle(it, true);
    renumber();
    it.querySelector('input:not([type=hidden])').focus();
  };
  form.addEventListener('submit', renumber);
  // questions repliées au départ (sauf s'il faut corriger quelque chose)
  if (!form.hasAttribute('data-errors')) list.querySelectorAll('.faqi').forEach(function (it) { toggle(it, false); });
  renumber();
  // aperçu du bandeau
  var pv = document.getElementById('bn-preview');
  form.addEventListener('input', update); form.addEventListener('change', update);
  function update() {
    pv.textContent = form.elements['banner[text]'].value.trim() || 'Aperçu du bandeau';
    pv.className = 'preview ' + (form.querySelector('[name="banner[style]"]:checked').value === 'warning' ? 'warning' : 'info');
  }
})();
</script>
@endsection
