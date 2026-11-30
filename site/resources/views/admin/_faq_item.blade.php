<div class="faqi open">
  <div class="faq-head">
    <span class="num">Question</span>
    <span class="qt">{{ $f['q'] ?? '' }}</span>
    <button type="button" class="ib" data-a="up" title="Monter" aria-label="Monter"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg></button>
    <button type="button" class="ib" data-a="down" title="Descendre" aria-label="Descendre"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
    <button type="button" class="ib txt" data-a="edit" aria-expanded="true">Modifier</button>
    @if (empty($f['compteur']))
      <button type="button" class="ib txt del" data-a="del">Supprimer</button>
    @endif
  </div>
  <div class="faq-body">
    @if (! empty($f['compteur']))
      <input type="hidden" name="faq[{{ $i }}][compteur]" value="1">
      <div class="hint-c">Le bouton « Ne pas compter mes visites » reste sous cette réponse : cette question ne peut pas être supprimée.</div>
    @endif
    <label class="champ">Question<input class="input" name="faq[{{ $i }}][q]" maxlength="200" value="{{ $f['q'] ?? '' }}"></label>
    <label class="champ">Réponse<textarea class="input" name="faq[{{ $i }}][a]" maxlength="2000" rows="4">{{ $f['a'] ?? '' }}</textarea></label>
  </div>
</div>
