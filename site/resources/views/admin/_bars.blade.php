{{--
  Graphique en barres, un jour par barre (les chiffres viennent du serveur).
  $series : [date => nombre | null] (null = pas encore de données, barre grise)
  $unit   : texte de l'infobulle (ex. « visiteur(s) »)
  $title  : nom du graphique pour les lecteurs d'écran
--}}
@php
  $vals = array_filter($series, fn ($v) => $v !== null);
  $max = max(array_merge([0], array_values($vals)));
  $n = max(count($series), 1);
  $keys = array_keys($series);
  $fmtDay = fn ($d) => \Illuminate\Support\Carbon::parse($d)->locale('fr')->isoFormat('D MMM');
  $dense = $n > 120 ? 'tres' : ($n > 40 ? 'dense' : '');
@endphp
<div class="graph-wrap">
  <div class="graph-y"><span>{{ $max }}</span><span>0</span></div>
  <div class="graph {{ $dense }}" role="img" aria-label="{{ $title }} : {{ array_sum($vals) }} au total">
    @foreach ($series as $d => $v)
      @php $delay = round(min($loop->index * 0.6 / $n, 0.6), 3); @endphp
      @if ($v === null)
        <i class="na" data-v="{{ $fmtDay($d) }} : pas encore de données"><b style="animation-delay:{{ $delay }}s"></b></i>
      @else
        <i class="{{ $v ? '' : 'z' }}" data-v="{{ $fmtDay($d) }} : {{ $v }} {{ $unit }}"><b style="height:{{ $max && $v ? max(round($v / $max * 100, 1), 2) : 0 }}%;animation-delay:{{ $delay }}s"></b></i>
      @endif
    @endforeach
  </div>
</div>
<div class="axe"><span>{{ $fmtDay($keys[0]) }}</span><span>{{ $fmtDay($keys[intdiv(count($keys), 2)]) }}</span><span>aujourd'hui</span></div>
