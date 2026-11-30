@extends('admin.layout')

@section('title', 'Statistiques')

@use('Illuminate\Support\Carbon')
@use('App\Services\Stats')
@php
  $fmt = fn ($n) => number_format((float) $n, $n == (int) $n ? 0 : 1, ',', "\u{202F}");
  $date = fn ($d) => Carbon::parse($d)->setTimezone(config('app.timezone'))->locale('fr')->isoFormat('D MMMM YYYY');
  $period = $days === 365 ? 'sur 1 an' : "sur $days jours";
  $none = 'Pas encore de données sur cette période.';
  $bars = function (array $items, string $class = '') use ($fmt) {
      $max = max(array_values($items) ?: [1]) ?: 1;
      $html = '';
      foreach ($items as $k => $n) {
          $html .= '<div class="row '.$class.'"><span class="k" title="'.e($k).'">'.e($k).'</span><div class="track"><i style="width: '.round($n / $max * 100, 1).'%"></i></div><span class="n">'.$fmt($n).'</span></div>';
      }
      return $html;
  };
  $ok = ! isset($usage['error']);
@endphp

@section('style')
  .funnel { display: grid; grid-template-columns: 1fr auto 1fr auto 1fr; gap: 10px; align-items: stretch; }
  .funnel .arrow { display: grid; place-items: center; color: var(--faint); font-size: 22px; }
  .funnel .tile .rate { display: inline-block; margin-top: 8px; font-size: 12px; font-weight: 700; color: #ddd; background: var(--card2); padding: 3px 8px; border-radius: 4px; }
  @media (max-width: 860px) { .funnel { grid-template-columns: 1fr; } .funnel .arrow { transform: rotate(90deg); height: 18px; } }
  .chart { position: relative; padding-left: 34px; }
  .chart svg { display: block; width: 100%; height: 160px; }
  .chart rect:hover + rect { filter: brightness(1.2); }
  .chart-y { position: absolute; left: 0; top: 0; bottom: 22px; display: flex; flex-direction: column; justify-content: space-between; color: var(--faint); font-size: 11px; font-variant-numeric: tabular-nums; }
  .axis { display: flex; justify-content: space-between; color: var(--faint); font-size: 11.5px; margin-top: 6px; }
  .card .sub { color: var(--muted); font-size: 13px; margin: -6px 0 12px; }
@endsection

@section('content')
<div class="top">
  <h1>Statistiques</h1>
  <span class="sp"></span>
  <div class="seg">
    @foreach (Stats::PERIODS as $d)
      <a href="{{ route('admin.stats', ['jours' => $d]) }}" class="{{ $days === $d ? 'on' : '' }}">{{ $d === 365 ? '1 an' : $d.' jours' }}</a>
    @endforeach
  </div>
  <form method="POST" action="{{ route('admin.refresh') }}">@csrf<button class="btn" type="submit">Actualiser</button></form>
</div>
<p class="lead">Les chiffres viennent du compteur anonyme du site et de l'app (GoatCounter) et de GitHub (téléchargements de l'installateur). Ils sont relus toutes les 10 minutes.</p>

@if ($ok)
  @include('admin._zero_usage', ['zeroAt' => $usage['zero_at'] ?? null])
@else
  <div class="errbox">{{ $usage['error'] }}</div>
@endif

@if ($ok)
  {{-- ───────── Images converties ───────── --}}
  <div class="eyebrow">Images converties</div>
  <h2>Ce que PressGo a fait {{ $period }}</h2>
  <div class="tiles">
    <div class="tile main"><div class="label">Images converties</div><div class="value">{{ $fmt($usage['images']) }}</div><div class="hint">images et PDF téléchargés, {{ $fmt($usage['images_today']) }} aujourd'hui</div></div>
    <div class="tile"><div class="label">Sur le site</div><div class="value">{{ $fmt($usage['images_site']) }}</div><div class="hint">dans le navigateur</div></div>
    <div class="tile"><div class="label">Dans l'app Windows</div><div class="value">{{ $fmt($usage['images_app']) }}</div><div class="hint">sur le PC, sans navigateur</div></div>
  </div>
  <div class="card">
    <h3>Images converties par jour</h3>
    <p class="sub">{{ $fmt($usage['images']) }} au total {{ $period }}</p>
    @include('admin._chart', ['series' => $usage['images_days'], 'unit' => 'image(s)', 'title' => 'Images converties par jour'])
  </div>
  <div class="cols">
    <div class="card"><h3>Par choix</h3><div class="rows">
      @if ($usage['intents']) {!! $bars($usage['intents']) !!} @else <div class="empty">{{ $none }}</div> @endif
    </div></div>
    <div class="card"><h3>Par façon de les recevoir</h3><div class="rows">
      @if ($usage['methods']) {!! $bars($usage['methods'], 'white') !!} @else <div class="empty">{{ $none }}</div> @endif
    </div>
    <div class="note">Compté une fois par téléchargement, quel que soit le nombre d'images.</div></div>
  </div>

  {{-- ───────── Site ───────── --}}
  <div class="eyebrow">Site</div>
  <h2>Visiteurs uniques {{ $period }}</h2>
  @include('admin._zero_visits', ['zeroAt' => $usage['visits_zero_at'] ?? null])
  <div class="tiles">
    <div class="tile main"><div class="label">Aujourd'hui</div><div class="value">{{ $fmt($usage['visits_today']) }}</div><div class="hint">personnes venues sur le site</div></div>
    <div class="tile"><div class="label">Moyenne par jour</div><div class="value">{{ $fmt($usage['visits_average']) }}</div><div class="hint">{{ $period }}</div></div>
    <div class="tile"><div class="label">Au total</div><div class="value">{{ $fmt($usage['visits']) }}</div><div class="hint">additionnés jour par jour</div></div>
  </div>
  <div class="card">
    <h3>Visiteurs uniques par jour</h3>
    @include('admin._chart', ['series' => $usage['visits_days'], 'unit' => 'visiteur(s)', 'title' => 'Visiteurs uniques par jour', 'color' => '#e5e5e5'])
  </div>
  <div class="note">Une personne est comptée une fois par jour, sans cookie. Sur 7 ou 30 jours, c'est l'addition des visiteurs de chaque jour.</div>
@endif

{{-- ───────── App Windows : parcours ───────── --}}
<div class="eyebrow">App Windows</div>
<h2>Du téléchargement à l'utilisation, {{ $period }}</h2>
@php
  if (isset($gh['error'])) {
      $dl = null; $dlHint = $gh['error'];
  } elseif ($daily['complete']) {
      $dl = $daily['total']; $dlHint = "installateurs téléchargés depuis GitHub $period.";
  } else {
      $dl = $gh['downloads'];
      $dlHint = $gh['zero_at']
          ? 'depuis la remise à zéro du '.$date($gh['zero_at']).' (le détail par jour se remplit au fil des relevés).'
          : 'depuis la première version : le compte par jour a commencé le '.($daily['first'] ? $date($daily['first']) : 'jour de la mise en route').'.';
  }
  $inst = $ok ? $usage['installs'] : null;
  $avg = $ok ? $usage['average'] : null;
@endphp
<div class="funnel">
  <div class="tile main">
    <div class="label">Téléchargements</div>
    <div class="value">{{ $dl === null ? '–' : $fmt($dl) }}</div>
    <div class="hint">PressGo_Setup.exe, {{ $dlHint }} Un téléchargement n'est pas forcément installé.</div>
  </div>
  <div class="arrow" aria-hidden="true">→</div>
  <div class="tile">
    <div class="label">Installations</div>
    <div class="value">{{ $inst === null ? '–' : $fmt($inst) }}</div>
    <div class="hint">Personnes qui ont ouvert l'app pour la toute première fois {{ $period }}.</div>
    @if ($dl && $inst !== null)
      <span class="rate">{{ $fmt(round($inst / $dl * 100)) }} % des téléchargements</span>
    @endif
  </div>
  <div class="arrow" aria-hidden="true">→</div>
  <div class="tile">
    <div class="label">Utilisateurs de l'appli (par jour)</div>
    <div class="value">{{ $avg === null ? '–' : $fmt($avg) }}</div>
    <div class="hint">Personnes qui ouvrent l'app, en moyenne par jour {{ $period }}. Une personne qui l'ouvre plusieurs fois le même jour compte une fois.</div>
  </div>
</div>
<div class="note">Ceux qui ont coupé le comptage (FAQ du site) ne sont pas comptés : les vrais chiffres sont un peu plus hauts.</div>

@if ($ok)
  @php
    $d30 = $usage30['days'] ?? $usage['days'];
    $a7 = Stats::lastDays($d30, 7);
    $a30 = Stats::lastDays($d30, 30);
  @endphp
  <div class="tiles" style="margin-top:10px">
    <div class="tile main"><div class="label">Aujourd'hui</div><div class="value">{{ $fmt($usage['today']) }}</div><div class="hint">personnes qui ont ouvert l'app</div></div>
    <div class="tile"><div class="label">7 derniers jours</div><div class="value">{{ $fmt($a7) }}</div><div class="hint">soit {{ $fmt(round($a7 / 7, 1)) }} par jour en moyenne</div></div>
    <div class="tile"><div class="label">30 derniers jours</div><div class="value">{{ $fmt($a30) }}</div><div class="hint">soit {{ $fmt(round($a30 / 30, 1)) }} par jour en moyenne</div></div>
  </div>
  <div class="note">L'app envoie au plus un signal par jour, sans savoir qui l'envoie. Sur 7 ou 30 jours, c'est donc l'addition des personnes de chaque jour : quelqu'un qui ouvre l'app tous les jours compte 7 fois sur la semaine.</div>

  <div class="card">
    <h3>Utilisateurs de l'appli par jour</h3>
    <p class="sub">{{ $fmt($usage['sum']) }} au total {{ $period }} · record : {{ $fmt($usage['max']) }}{{ $usage['max_day'] ? ' le '.$date($usage['max_day']) : '' }}</p>
    @include('admin._chart', ['series' => $usage['days'], 'unit' => 'personne(s)', 'title' => 'Utilisateurs de l\'appli par jour'])
  </div>
  <div class="card">
    <h3>Nouvelles installations par jour</h3>
    <p class="sub">{{ $fmt($usage['installs']) }} {{ $period }}</p>
    @include('admin._chart', ['series' => $usage['installs_days'], 'unit' => 'installation(s)', 'title' => 'Nouvelles installations par jour', 'color' => '#e5e5e5'])
  </div>
@endif

<div class="card">
  <h3>Téléchargements par jour</h3>
  @if ($daily['first'] && ! array_filter($daily['days'], fn ($v) => $v !== null))
    <div class="empty">Premier relevé fait le {{ $date($daily['first']) }} : les téléchargements par jour apparaîtront à partir du jour suivant (GitHub ne donne qu'un total, il faut deux relevés pour voir la différence).</div>
  @elseif ($daily['first'])
    <p class="sub">{{ $fmt($daily['total']) }} {{ $period }} (jours connus) · relevés quotidiens depuis le {{ $date($daily['first']) }}</p>
    @include('admin._chart', ['series' => $daily['days'], 'unit' => 'téléchargement(s)', 'title' => 'Téléchargements par jour'])
    <div class="note">GitHub donne seulement un total par version : le site note ce total chaque jour et fait la différence. Les jours avant le premier relevé apparaissent en gris.</div>
  @else
    <div class="empty">Pas encore de relevé : GitHub ne répond pas pour le moment. Le premier relevé se fera à la prochaine visite de cette page.</div>
  @endif
</div>

@if ($ok)
  {{-- ───────── Répartition ───────── --}}
  <div class="eyebrow">Répartition</div>
  <h2>Versions et pays {{ $period }}</h2>
  <div class="cols">
    <div class="card"><h3>Version de l'app</h3><div class="rows">
      @if ($usage['versions']) {!! $bars($usage['versions']) !!} @else <div class="empty">Pas encore de lancement de l'app sur cette période.</div> @endif
    </div>
    <div class="note">Comptés en jours d'utilisation : une personne qui ouvre l'app 3 jours compte 3.</div></div>
    <div class="card"><h3>Par pays</h3><div class="rows">
      @php $countries = collect($usage['countries'])->pluck('count', 'name')->all(); @endphp
      @if ($countries) {!! $bars($countries, 'white') !!} @else <div class="empty">{{ $none }}</div> @endif
    </div>
    <div class="note">Tous les signaux confondus (visites, lancements, images).</div></div>
  </div>
@endif

{{-- ───────── Téléchargements par version ───────── --}}
<div class="eyebrow">Téléchargements</div>
<h2>Par version, d'après GitHub</h2>
@if (isset($gh['error']))
  <div class="errbox">{{ $gh['error'] }}</div>
@else
  @include('admin._zero_downloads', ['zeroAt' => $gh['zero_at']])
  <div class="card"><h3>Installateurs téléchargés par version</h3><div class="rows">
    @php $rel = collect($gh['releases'])->take(20)->pluck('downloads', 'tag')->all(); @endphp
    @if ($rel) {!! $bars($rel) !!} @else <div class="empty">Aucune version publiée.</div> @endif
  </div></div>
@endif
@endsection
