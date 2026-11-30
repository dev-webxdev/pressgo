{{-- « Remettre à zéro » du compteur (images, app, pays ; les visiteurs du site ont leur propre bouton) (GoatCounter n'est pas modifié : on compte seulement à partir d'un moment) --}}
<div class="zero">
  @if ($zeroAt)
    @php $z = \Illuminate\Support\Carbon::parse($zeroAt)->setTimezone(config('app.timezone')); @endphp
    Comptés depuis le {{ $z->isoFormat($z->format('H:i') === '00:00' ? 'DD/MM/YYYY' : 'DD/MM/YYYY [à] HH:mm') }}.
  @else
    Comptés depuis le premier signal reçu.
  @endif
  <form method="POST" action="{{ route('admin.zero.usage') }}" data-confirm-title="Remettre à zéro ?" data-confirm-ok="Remettre à zéro" data-confirm="Les images, lancements de l'app, versions et pays seront comptés à partir de maintenant : tout repart de 0. Rien n'est effacé chez GoatCounter, et tu pourras annuler.">@csrf<button class="btn ghost sm" type="submit">Remettre à zéro</button></form>
  @if ($zeroAt)
    <form method="POST" action="{{ route('admin.zero.usage') }}" data-confirm-title="Annuler la remise à zéro ?" data-confirm-ok="Oui, tout recompter" data-confirm="Tout sera de nouveau compté depuis le premier signal reçu.">@csrf<input type="hidden" name="annuler" value="1"><button class="btn ghost sm" type="submit">Annuler la remise à zéro</button></form>
  @endif
</div>
