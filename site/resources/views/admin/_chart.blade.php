{{--
  Graphique en barres, un jour par barre.
  $series : [date => nombre | null] (null = pas encore de données, barre hachurée)
  $unit   : texte de l'infobulle (ex. « personne(s) »)
--}}
@php
  $vals = array_filter($series, fn ($v) => $v !== null);
  $max = max(array_merge([0], array_values($vals)));
  $scale = $max > 0 ? $max : 1;
  $n = max(count($series), 1);
  $w = 1000; $h = 160; $gap = $n > 120 ? 0.5 : ($n > 40 ? 2 : 4);
  $bw = max(($w - $gap * ($n - 1)) / $n, 0.5);
  $keys = array_keys($series);
  $fmtDay = fn ($d) => \Illuminate\Support\Carbon::parse($d)->locale('fr')->isoFormat('D MMM');
  $sum = array_sum($vals);
@endphp
<div class="chart">
  <div class="chart-y"><span>{{ $max }}</span><span>0</span></div>
  <svg viewBox="0 0 {{ $w }} {{ $h }}" preserveAspectRatio="none" role="img" aria-label="{{ $title ?? 'Graphique' }} : {{ $sum }} au total">
    <line x1="0" y1="{{ $h - .5 }}" x2="{{ $w }}" y2="{{ $h - .5 }}" stroke="#2a2a2a" stroke-width="1" vector-effect="non-scaling-stroke"/>
    @foreach ($series as $d => $v)
      @php $x = $loop->index * ($bw + $gap); @endphp
      @if ($v === null)
        <rect x="{{ round($x, 2) }}" y="{{ $h - 3 }}" width="{{ round($bw, 2) }}" height="3" fill="#1f1f1f"><title>{{ $fmtDay($d) }} : pas encore de données</title></rect>
      @else
        @php $bh = $v > 0 ? max($v / $scale * ($h - 4), 3) : 0; @endphp
        <rect x="{{ round($x, 2) }}" y="0" width="{{ round($bw, 2) }}" height="{{ $h }}" fill="transparent"><title>{{ $fmtDay($d) }} : {{ $v }} {{ $unit }}</title></rect>
        @if ($bh > 0)
          <rect x="{{ round($x, 2) }}" y="{{ round($h - $bh, 2) }}" width="{{ round($bw, 2) }}" height="{{ round($bh, 2) }}" fill="{{ $color ?? '#8b5cf6' }}" rx="{{ $bw > 6 ? 2 : 0 }}" pointer-events="none"/>
        @endif
      @endif
    @endforeach
  </svg>
  <div class="axis"><span>{{ $fmtDay($keys[0]) }}</span><span>{{ $fmtDay($keys[intdiv(count($keys), 2)]) }}</span><span>aujourd'hui</span></div>
</div>
