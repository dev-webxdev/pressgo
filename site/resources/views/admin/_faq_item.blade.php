<div class="faq-item">
  <div class="faq-head">
    <b>Question</b><span class="sp"></span>
    <button type="button" class="ib" data-a="up" title="Monter" aria-label="Monter">↑</button>
    <button type="button" class="ib" data-a="down" title="Descendre" aria-label="Descendre">↓</button>
    @if (empty($f['compteur']))
      <button type="button" class="ib del" data-a="del">Supprimer</button>
    @endif
  </div>
  @if (! empty($f['compteur']))
    <input type="hidden" name="faq[{{ $i }}][compteur]" value="1">
    <div class="hint-c">Le bouton « Ne pas compter mes visites » reste sous cette réponse : cette question ne peut pas être supprimée.</div>
  @endif
  <label class="f">Question<input class="input" name="faq[{{ $i }}][q]" maxlength="200" value="{{ $f['q'] ?? '' }}"></label>
  <label class="f">Réponse<textarea class="input" name="faq[{{ $i }}][a]" maxlength="2000">{{ $f['a'] ?? '' }}</textarea></label>
</div>
