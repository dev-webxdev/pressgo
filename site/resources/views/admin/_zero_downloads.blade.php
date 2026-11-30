{{-- « Remettre à zéro » des téléchargements (rien n'est modifié sur GitHub) --}}
<div class="zero">
  @if ($zeroAt)
    Comptés depuis la remise à zéro du {{ \Illuminate\Support\Carbon::parse($zeroAt)->setTimezone(config('app.timezone'))->locale('fr')->isoFormat('D MMMM YYYY [à] HH:mm') }}.
  @else
    Comptés depuis la première version.
  @endif
  <form method="POST" action="{{ route('admin.zero') }}" data-confirm-title="Remettre à zéro ?" data-confirm-ok="Remettre à zéro" data-confirm="Les téléchargements seront comptés à partir de maintenant. Rien n'est modifié sur GitHub, et tu pourras annuler.">@csrf<button class="btn ghost sm" type="submit">Remettre à zéro</button></form>
  @if ($zeroAt)
    <form method="POST" action="{{ route('admin.zero') }}" data-confirm-title="Annuler la remise à zéro ?" data-confirm-ok="Oui, tout recompter" data-confirm="Les téléchargements seront de nouveau comptés depuis la première version.">@csrf<input type="hidden" name="annuler" value="1"><button class="btn ghost sm" type="submit">Annuler la remise à zéro</button></form>
  @endif
</div>
