@extends('admin.layout')

@section('title', 'Tableau de bord')

@php
  $fmt = fn ($n) => number_format((float) $n, $n == (int) $n ? 0 : 1, ',', "\u{202F}");
  $day = fn ($d) => \Illuminate\Support\Carbon::parse($d)->locale('fr')->isoFormat('D MMM');
  $period = $days === 365 ? '1 an' : $days.' jours';
@endphp

@section('style')
  .days { display: flex; align-items: flex-end; gap: 3px; height: 150px; padding-top: 8px; }
  .days .d { flex: 1; min-width: 2px; background: var(--accent); border-radius: 3px 3px 0 0; opacity: .9; }
  .days .d.zero { background: var(--card2); height: 3px !important; }
  .days .d:hover { opacity: 1; filter: brightness(1.15); }
  .axis { display: flex; justify-content: space-between; color: var(--faint); font-size: 11.5px; margin-top: 6px; }
@endsection

@section('content')
<div class="top">
  <h1>Tableau de bord</h1>
  <span class="sp"></span>
  <div class="seg">
    @foreach ([7 => '7 jours', 30 => '30 jours', 365 => '1 an'] as $d => $l)
      <a href="{{ route('admin.dashboard', ['jours' => $d]) }}" class="{{ $days === $d ? 'on' : '' }}">{{ $l }}</a>
    @endforeach
  </div>
  <form method="POST" action="{{ route('admin.refresh') }}">@csrf<button class="btn" type="submit">Actualiser</button></form>
</div>

{{-- ───────── Utilisation (GoatCounter) ───────── --}}
<div class="eyebrow">Utilisation</div>
<h2>Ce que PressGo a converti</h2>
@if (isset($usage['error']))
  <div class="errbox">{{ $usage['error'] }}</div>
@else
  @include('admin._zero_usage', ['zeroAt' => $usage['zero_at'] ?? null])
  @include('admin._zero_visits', ['zeroAt' => $usage['visits_zero_at'] ?? null, 'label' => 'Visiteurs uniques comptés'])
  <div class="tiles">
    <div class="tile main"><div class="label">Images converties</div><div class="value">{{ $fmt($usage['images']) }}</div><div class="hint">{{ $fmt($usage['images_site']) }} sur le site · {{ $fmt($usage['images_app']) }} dans l'app, sur {{ $period }}</div></div>
    <div class="tile"><div class="label">Visiteurs uniques</div><div class="value">{{ $fmt($usage['visits']) }}</div><div class="hint">{{ $fmt($usage['visits_today']) }} aujourd'hui · {{ $fmt($usage['visits_average']) }} par jour en moyenne</div></div>
    <div class="tile"><div class="label">Utilisateurs de l'appli (par jour)</div><div class="value">{{ $fmt($usage['launches']) }}</div><div class="hint">dont {{ $fmt($usage['installs']) }} première{{ $usage['installs'] > 1 ? 's' : '' }} ouverture{{ $usage['installs'] > 1 ? 's' : '' }} sur {{ $period }}</div></div>
  </div>
  @php $top = max(max($usage['images_days'] ?: [0]), 1); $keys = array_keys($usage['images_days']); @endphp
  <div class="card">
    <h3>Images converties par jour</h3>
    <div class="days">
      @foreach ($usage['images_days'] as $d => $v)
        <div class="d {{ $v ? '' : 'zero' }}" style="height: {{ round($v / $top * 100, 1) }}%" title="{{ $day($d) }} : {{ $v }} image(s)"></div>
      @endforeach
    </div>
    <div class="axis"><span>{{ $day($keys[0]) }}</span><span>aujourd'hui</span></div>
  </div>
  <div class="note">Chiffres anonymes : visiteurs uniques et nombre d'images téléchargées. Une personne est comptée une fois par jour, sans cookie. Sur 7 ou 30 jours, c'est l'addition des visiteurs de chaque jour. Ceux qui ont coupé le comptage (FAQ du site) ou activé « Ne pas me suivre » ne sont pas comptés. <a class="more" href="{{ route('admin.stats', ['jours' => $days]) }}">Toutes les statistiques →</a></div>
@endif

{{-- ───────── Téléchargements (GitHub) ───────── --}}
<div class="eyebrow">App Windows</div>
<h2>Téléchargements d'après GitHub</h2>
@if (isset($gh['error']))
  <div class="errbox">{{ $gh['error'] }}</div>
@else
  @include('admin._zero_downloads', ['zeroAt' => $gh['zero_at']])
  <div class="tiles">
    <div class="tile main"><div class="label">Installateurs téléchargés</div><div class="value">{{ $fmt($gh['downloads']) }}</div><div class="hint">PressGo_Setup.exe, pas forcément installé</div></div>
    <div class="tile"><div class="label">Dernière version</div><div class="value" style="font-size:32px">{{ $gh['latest']['tag'] ?? '–' }}</div>
      <div class="hint">{{ isset($gh['latest']) ? 'publiée le '.\Illuminate\Support\Carbon::parse($gh['latest']['date'])->locale('fr')->isoFormat('D MMMM YYYY') : '' }}</div></div>
  </div>
@endif

{{-- ───────── À traiter ───────── --}}
<div class="eyebrow">À traiter</div>
<h2>Messages et bugs</h2>
<div class="tiles">
  <a class="tile {{ $newMessages ? 'main' : '' }}" href="{{ route('admin.messages', ['statut' => 'nouveau']) }}"><div class="label">Nouveaux messages</div><div class="value">{{ $fmt($newMessages) }}</div><div class="hint">envoyés avec « Nous écrire », pas encore lus →</div></a>
  <a class="tile" href="{{ route('admin.bugs') }}"><div class="label">Bugs ouverts</div><div class="value">{{ $openBugs === null ? '–' : $fmt($openBugs) }}</div><div class="hint">{{ $openBugs === null ? 'GitHub ne répond pas pour le moment' : 'signalés sur GitHub →' }}</div></a>
</div>
@endsection
