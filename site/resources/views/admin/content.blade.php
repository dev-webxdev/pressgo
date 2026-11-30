@extends('admin.layout')

@section('title', 'Contenu du site')

@section('style')
  .sec { background: var(--card); border-radius: var(--radius); padding: 20px; margin-top: 14px; }
  .sec > h2 { font-size: 20px; margin: 0 0 4px; }
  .sec > p.lead { margin-bottom: 16px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 760px) { .two { grid-template-columns: 1fr; } }
  label.f { display: grid; gap: 5px; font-size: 13px; font-weight: 700; color: #cfcfcf; }
  label.f small { color: var(--faint); font-weight: 500; }
  textarea.input { resize: vertical; min-height: 70px; }
  .switch { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; cursor: pointer; margin-bottom: 14px; }
  .switch input { width: 18px; height: 18px; accent-color: var(--accent); }
  .radios { display: flex; gap: 8px; flex-wrap: wrap; }
  .radios label { display: inline-flex; align-items: center; gap: 7px; background: var(--card2); padding: 7px 12px; border-radius: 4px; font-size: 13.5px; cursor: pointer; }
  .radios input { accent-color: var(--accent); }
  .stack { display: grid; gap: 12px; }
  .faq-item { background: var(--card2); border-radius: 6px; padding: 14px; display: grid; gap: 10px; }
  .faq-head { display: flex; align-items: center; gap: 6px; }
  .faq-head b { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
  .faq-head .sp { flex: 1; }
  .ib { background: rgba(255,255,255,.07); border: 0; color: #ddd; border-radius: 4px; height: 30px; min-width: 30px; padding: 0 9px; cursor: pointer; font-weight: 700; font-size: 13px; }
  .ib:hover { background: rgba(255,255,255,.15); color: #fff; }
  .ib.del:hover { background: var(--accent-soft); color: var(--accent); }
  .ib:disabled { opacity: .3; cursor: default; }
  .hint-c { color: var(--muted); font-size: 12.5px; }
  .errs { background: var(--card); border: 1px solid rgba(139,92,246,.45); border-radius: var(--radius); padding: 12px 16px; color: #ddd6fe; margin-top: 12px; font-size: 14px; }
  .errs ul { margin: 4px 0 0; padding-left: 18px; }
  .save { position: sticky; bottom: 0; display: flex; gap: 10px; align-items: center; justify-content: flex-end; padding: 14px 0; margin-top: 10px; background: linear-gradient(transparent, #000 35%); }
  .preview { margin-top: 12px; border-radius: 6px; padding: 10px 14px; font-size: 14px; font-weight: 600; text-align: center; }
  .preview.info { background: #7c3aed; color: #fff; }
  .preview.warning { background: #f5a524; color: #111; }
@endsection

@section('content')
<div class="top"><h1>Contenu du site</h1></div>
<p class="lead">Change les textes du site sans toucher au code. Les visiteurs voient la nouvelle version dès que tu enregistres.</p>

@if ($errors->any())
  <div class="errs">Quelque chose ne va pas :<ul>@foreach ($errors->all() as $e)<li>{{ $e }}</li>@endforeach</ul></div>
@endif

<form method="POST" action="{{ route('admin.content.update') }}" id="content-form">
  @csrf @method('PUT')

  {{-- ───────── Bandeau d'annonce ───────── --}}
  <div class="sec">
    <h2>Bandeau d'annonce</h2>
    <p class="lead">Une bande en haut des pages du site (convertisseur et « Nous écrire »), pour annoncer une nouvelle version ou prévenir d'un souci. Les visiteurs peuvent la fermer. L'app Windows ne l'affiche pas.</p>
    @php $b = old('banner', $banner); @endphp
    <label class="switch"><input type="hidden" name="banner[on]" value="0"><input type="checkbox" name="banner[on]" value="1" {{ ! empty($b['on']) ? 'checked' : '' }}> Afficher le bandeau</label>
    <div class="stack">
      <div class="radios">
        <label><input type="radio" name="banner[style]" value="info" {{ ($b['style'] ?? 'info') === 'info' ? 'checked' : '' }}> Information (violet)</label>
        <label><input type="radio" name="banner[style]" value="warning" {{ ($b['style'] ?? '') === 'warning' ? 'checked' : '' }}> Attention (orange)</label>
      </div>
      <label class="f">Texte<input class="input" name="banner[text]" maxlength="300" value="{{ $b['text'] ?? '' }}" placeholder="L'app Windows 1.2 est sortie : elle allège aussi les PDF"></label>
      <label class="f">Lien <small>facultatif, adresse complète (https://…). Le bandeau devient cliquable.</small><input class="input" type="url" name="banner[link]" maxlength="300" value="{{ $b['link'] ?? '' }}" placeholder="https://…"></label>
    </div>
    <div class="preview {{ ($b['style'] ?? 'info') === 'warning' ? 'warning' : 'info' }}" id="bn-preview">{{ ($b['text'] ?? '') ?: 'Aperçu du bandeau' }}</div>
  </div>

  {{-- ───────── Titre de l'accueil ───────── --}}
  <div class="sec">
    <h2>Titre de l'accueil</h2>
    <p class="lead">Le grand titre en haut du convertisseur et la phrase en dessous. La fin du titre (facultative) s'affiche en violet.</p>
    @php $h = old('hero', $hero); @endphp
    <div class="stack">
      <div class="two">
        <label class="f">Titre<input class="input" name="hero[title]" maxlength="120" required value="{{ $h['title'] ?? '' }}"></label>
        <label class="f">Fin du titre, en couleur <small>facultatif</small><input class="input" name="hero[title_em]" maxlength="120" value="{{ $h['title_em'] ?? '' }}"></label>
      </div>
      <label class="f">Sous-titre<textarea class="input" name="hero[lead]" maxlength="400" required>{{ $h['lead'] ?? '' }}</textarea></label>
    </div>
  </div>

  {{-- ───────── FAQ ───────── --}}
  <div class="sec">
    <h2>Questions fréquentes</h2>
    <p class="lead">Les questions en bas du convertisseur, dans l'ordre affiché. Dans une réponse, tu peux mettre un mot en gras avec &lt;strong&gt;mot&lt;/strong&gt; et un lien avec &lt;a href="https://…"&gt;texte&lt;/a&gt;. Une ligne vide commence un nouveau paragraphe.</p>
    <div class="stack" id="faq-list">
      @foreach (old('faq', $faq) as $f)
        @include('admin._faq_item', ['i' => $loop->index, 'f' => $f])
      @endforeach
    </div>
    <div style="margin-top:12px"><button type="button" class="btn ghost sm" id="faq-add">+ Ajouter une question</button></div>
    <template id="faq-tpl">@include('admin._faq_item', ['i' => '__I__', 'f' => []])</template>
  </div>

  <div class="save">
    <a class="btn ghost" href="{{ route('admin.content') }}">Annuler les changements</a>
    <button class="btn" type="submit">Enregistrer</button>
  </div>
</form>

<script>
(function () {
  var list = document.getElementById('faq-list');
  var tpl = document.getElementById('faq-tpl');
  // numérote les questions dans l'ordre de la page (c'est l'ordre enregistré)
  function renumber() {
    var items = list.querySelectorAll('.faq-item');
    items.forEach(function (it, n) {
      it.querySelector('.faq-head b').textContent = 'Question ' + (n + 1);
      it.querySelectorAll('[name^="faq["]').forEach(function (el) { el.name = el.name.replace(/^faq\[[^\]]*\]/, 'faq[' + n + ']'); });
      it.querySelector('[data-a="up"]').disabled = n === 0;
      it.querySelector('[data-a="down"]').disabled = n === items.length - 1;
    });
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var it = b.closest('.faq-item');
    if (b.dataset.a === 'up' && it.previousElementSibling) list.insertBefore(it, it.previousElementSibling);
    if (b.dataset.a === 'down' && it.nextElementSibling) list.insertBefore(it.nextElementSibling, it);
    // rien n'est perdu avant « Enregistrer » : « Annuler les changements » remet tout comme avant
    if (b.dataset.a === 'del') it.remove();
    renumber();
  });
  document.getElementById('faq-add').onclick = function () {
    var div = document.createElement('div');
    div.innerHTML = tpl.innerHTML.trim();
    var it = div.firstElementChild;
    list.appendChild(it);
    renumber();
    it.querySelector('input').focus();
  };
  document.getElementById('content-form').addEventListener('submit', renumber);
  renumber();
  // aperçu du bandeau
  var form = document.getElementById('content-form'), pv = document.getElementById('bn-preview');
  form.addEventListener('input', update); form.addEventListener('change', update);
  function update() {
    pv.textContent = form.elements['banner[text]'].value.trim() || 'Aperçu du bandeau';
    pv.className = 'preview ' + (form.querySelector('[name="banner[style]"]:checked').value === 'warning' ? 'warning' : 'info');
  }
})();
</script>
@endsection
