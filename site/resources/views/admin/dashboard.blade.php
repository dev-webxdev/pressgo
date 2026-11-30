@extends('admin.layout')

@section('title', 'Vue d\'ensemble')

@use('Illuminate\Support\Carbon')
@use('App\Services\Stats')
@php
  $fmt = fn ($n) => number_format((float) $n, $n == (int) $n ? 0 : 1, ',', "\u{202F}");
  $date = fn ($d) => Carbon::parse($d)->setTimezone(config('app.timezone'))->locale('fr')->isoFormat('D MMMM YYYY');
  $short = fn (?Carbon $z) => $z ? $z->isoFormat($z->format('H:i') === '00:00' ? 'DD/MM/YYYY' : 'DD/MM/YYYY [à] HH:mm') : null;
  $period = $days === 365 ? 'sur 1 an' : "sur $days jours";
  $none = 'Pas encore de données sur cette période.';
  $ok = ! isset($usage['error']);

  // barres horizontales d'une répartition (libellé, barre, nombre)
  $barres = function (array $items) use ($fmt) {
      $max = max(array_values($items) ?: [1]) ?: 1;
      $total = array_sum($items) ?: 1;
      $html = '';
      foreach ($items as $k => $n) {
          $html .= '<div class="barre"><span title="'.e($k).'">'.e($k).'</span><div class="f"><i style="width:'.round($n / $max * 100, 1).'%"></i></div>'
              .'<b title="'.round($n / $total * 100).' %">'.$fmt($n).'</b></div>';
      }
      return $html;
  };

  // petite courbe d'une tuile : au plus 30 points (les jours sont additionnés par paquets)
  $spark = function (array $series) {
      $vals = array_map(fn ($v) => (int) $v, array_values($series));
      if (! $vals) {
          return '';
      }
      $size = (int) ceil(count($vals) / 30);
      $pts = array_map('array_sum', array_chunk($vals, max($size, 1)));
      $max = max($pts) ?: 1;
      $n = count($pts);
      return collect($pts)->map(fn ($v, $i) => round($n > 1 ? $i / ($n - 1) * 72 : 36, 1).','.round(23 - $v / $max * 20, 1))->implode(' ');
  };

  // téléchargements : par jour si la période est couverte par les relevés, sinon le total depuis la remise à zéro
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

  $kpis = [
      'visits' => ['Visiteurs uniques', $ok ? $usage['visits'] : null, $ok ? $usage['visits_days'] : []],
      'app' => ['Utilisateurs de l\'appli (par jour)', $ok ? $usage['launches'] : null, $ok ? $usage['days'] : []],
      'images' => ['Images converties', $ok ? $usage['images'] : null, $ok ? $usage['images_days'] : []],
      'downloads' => ['Téléchargements', $dl, $daily['days']],
  ];
  $first = $ok ? 'visits' : 'downloads';
@endphp

@section('style')
  /* 4 chiffres clés */
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .kpi { background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; text-align: left; position: relative; transition: border-color .2s, box-shadow .2s; min-height: 96px; }
  .kpi:hover { border-color: var(--line2); }
  .kpi.on { border-color: #111; box-shadow: 0 6px 18px -10px rgba(0,0,0,.3); }
  .kpi .l { font-size: 12.5px; color: var(--txt2); font-weight: 500; display: block; padding-right: 4px; }
  .kpi .v { display: block; font-size: 26px; font-weight: 600; letter-spacing: -.03em; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .kpi .d { font-size: 12px; font-weight: 600; color: var(--ok); }
  .kpi .d.down { color: var(--err); }
  .kpi .d.flat { color: var(--txt3); }
  .kpi svg { position: absolute; right: 14px; bottom: 14px; width: 72px; height: 26px; overflow: visible; }
  /* grand graphique */
  .ctete { display: flex; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
  .ctete > div:first-child { flex: 1; min-width: 200px; }
  .graph-wrap { position: relative; padding-left: 30px; margin-top: 14px; }
  .graph-y { position: absolute; left: 0; top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: space-between; color: var(--txt3); font-size: 11px; font-variant-numeric: tabular-nums; }
  .graph { height: 200px; display: flex; align-items: stretch; gap: 4px; border-bottom: 1px solid var(--line); }
  .graph.dense { gap: 2px; }
  .graph.tres { gap: 0; }
  .graph i { flex: 1; min-width: 0; display: flex; align-items: flex-end; position: relative; cursor: default; }
  .graph i b { display: block; width: 100%; border-radius: 4px 4px 1px 1px; background: linear-gradient(180deg, var(--acc), var(--acc2)); opacity: .85; transform-origin: bottom; animation: pousse .6s cubic-bezier(.2,.8,.2,1) both; }
  .graph.dense i b { border-radius: 2px 2px 0 0; }
  .graph.tres i b { border-radius: 0; }
  .graph i:hover b { opacity: 1; }
  .graph i.z b { height: 2px !important; background: var(--line); opacity: 1; }
  .graph i.na b { height: 4px; background: repeating-linear-gradient(90deg, var(--line) 0 2px, transparent 2px 4px); opacity: 1; }
  .graph i:hover::after { content: attr(data-v); position: absolute; bottom: calc(100% + 6px); left: 50%; transform: translateX(-50%); background: #111; color: #fff; font-size: 11px; font-weight: 500; border-radius: 5px; padding: 2px 7px; white-space: nowrap; z-index: 2; pointer-events: none; }
  .graph i:first-child:hover::after { left: 0; transform: none; }
  .graph i:last-child:hover::after { left: auto; right: 0; transform: none; }
  @keyframes pousse { from { transform: scaleY(0); } }
  .axe { display: flex; justify-content: space-between; font-size: 11px; color: var(--txt3); margin: 6px 0 0 30px; }
  /* répartitions et versions */
  .deux { display: grid; grid-template-columns: 1.2fr 1fr; gap: 12px; }
  .deux > .carte { min-width: 0; }
  .onglets { display: flex; gap: 14px; border-bottom: 1px solid var(--line); margin: -2px 0 12px; overflow-x: auto; scrollbar-width: none; }
  .onglets::-webkit-scrollbar { display: none; }
  .onglets button { padding: 6px 0; font-size: 13px; color: var(--txt3); font-weight: 500; border: 0; background: none; border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; }
  .onglets button:hover { color: var(--txt2); }
  .onglets button.on { color: var(--txt); border-color: #111; }
  .barre { display: grid; grid-template-columns: minmax(90px, 150px) 1fr 52px; gap: 10px; align-items: center; font-size: 13px; margin: 8px 0; }
  .barre span:first-child { color: var(--txt2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .barre .f { height: 8px; border-radius: 5px; background: var(--bg); overflow: hidden; }
  .barre .f i { display: block; height: 100%; min-width: 2px; border-radius: 5px; background: linear-gradient(90deg, var(--acc), var(--acc2)); animation: remplit .8s ease both; }
  @keyframes remplit { from { width: 0; } }
  .barre b { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
  .ver { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
  .ver:last-of-type { border-bottom: 0; }
  .ver > span:first-child { font-weight: 500; }
  .ver small { color: var(--txt3); font-size: 12px; text-align: right; }
  .ver b { font-weight: 600; font-variant-numeric: tabular-nums; }
  .pastille { font-size: 11px; font-weight: 600; border-radius: 999px; padding: 1px 8px; background: var(--acc-soft); color: var(--acc); margin-left: 4px; }
  .liste { max-height: 320px; overflow-y: auto; }
  @media (max-width: 900px) { .kpis { grid-template-columns: 1fr 1fr; } .deux { grid-template-columns: 1fr; } }
  @media (max-width: 420px) { .kpi svg { display: none; } .kpi .v { font-size: 22px; } }
@endsection

@section('content')
<div class="tete">
  <h1>Vue d'ensemble</h1>
  <span class="sp"></span>
  <nav class="seg" aria-label="Période">
    @foreach (Stats::PERIODS as $d)
      <a href="{{ route('admin.dashboard', ['jours' => $d]) }}" class="{{ $days === $d ? 'on' : '' }}">{{ $d === 365 ? '1 an' : $d.' j' }}</a>
    @endforeach
  </nav>
  {{-- actions rares : actualiser, remises à zéro (chacune avec sa confirmation) --}}
  <details class="plus">
    <summary aria-label="Plus d'actions" title="Plus d'actions"><svg class="i" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></summary>
    <div class="menu">
      <div class="grp">
        <form method="POST" action="{{ route('admin.refresh') }}">@csrf<button type="submit">Actualiser les chiffres<small>GoatCounter et GitHub sont relus toutes les 10 minutes</small></button></form>
      </div>
      <div class="grp">
        <div class="gt">Visiteurs du site</div>
        <span class="info">Visiteurs uniques comptés depuis {{ $visitsZero ? 'le '.$short($visitsZero) : 'le premier signal reçu' }}.</span>
        <form method="POST" action="{{ route('admin.zero.visits') }}" data-confirm-title="Remettre à zéro ?" data-confirm-ok="Remettre à zéro" data-confirm="Les visiteurs du site seront comptés à partir de maintenant : tout repart de 0. Rien n'est effacé chez GoatCounter, et tu pourras annuler.">@csrf<button type="submit">Remettre à zéro les visiteurs</button></form>
        @if ($visitsZero)
          <form method="POST" action="{{ route('admin.zero.visits') }}" data-confirm-title="Annuler la remise à zéro ?" data-confirm-ok="Oui, tout recompter" data-confirm="Les visiteurs du site seront de nouveau comptés depuis le premier signal reçu.">@csrf<input type="hidden" name="annuler" value="1"><button type="submit">Annuler la remise à zéro</button></form>
        @endif
      </div>
      <div class="grp">
        <div class="gt">Utilisation : images, appli, versions, pays</div>
        <span class="info">Comptés depuis {{ $usageZero ? 'le '.$short($usageZero) : 'le premier signal reçu' }}.</span>
        <form method="POST" action="{{ route('admin.zero.usage') }}" data-confirm-title="Remettre à zéro ?" data-confirm-ok="Remettre à zéro" data-confirm="Les images, lancements de l'app, versions et pays seront comptés à partir de maintenant : tout repart de 0. Rien n'est effacé chez GoatCounter, et tu pourras annuler.">@csrf<button type="submit">Remettre à zéro l'utilisation</button></form>
        @if ($usageZero)
          <form method="POST" action="{{ route('admin.zero.usage') }}" data-confirm-title="Annuler la remise à zéro ?" data-confirm-ok="Oui, tout recompter" data-confirm="Tout sera de nouveau compté depuis le premier signal reçu.">@csrf<input type="hidden" name="annuler" value="1"><button type="submit">Annuler la remise à zéro</button></form>
        @endif
      </div>
      <div class="grp">
        <div class="gt">Téléchargements (GitHub)</div>
        <span class="info">{{ $downloadsZero ? 'Comptés depuis la remise à zéro du '.$downloadsZero->locale('fr')->isoFormat('D MMMM YYYY [à] HH:mm').'.' : 'Comptés depuis la première version.' }}</span>
        <form method="POST" action="{{ route('admin.zero') }}" data-confirm-title="Remettre à zéro ?" data-confirm-ok="Remettre à zéro" data-confirm="Les téléchargements seront comptés à partir de maintenant. Rien n'est modifié sur GitHub, et tu pourras annuler.">@csrf<button type="submit">Remettre à zéro les téléchargements</button></form>
        @if ($downloadsZero)
          <form method="POST" action="{{ route('admin.zero') }}" data-confirm-title="Annuler la remise à zéro ?" data-confirm-ok="Oui, tout recompter" data-confirm="Les téléchargements seront de nouveau comptés depuis la première version.">@csrf<input type="hidden" name="annuler" value="1"><button type="submit">Annuler la remise à zéro</button></form>
        @endif
      </div>
    </div>
  </details>
</div>

{{-- ───────── 4 chiffres clés : un clic change le grand graphique ───────── --}}
<div class="kpis" data-tabs="kpi" role="tablist">
  @foreach ($kpis as $k => [$label, $value, $series])
    @php $c = $change[$k] ?? null; @endphp
    <button type="button" class="kpi {{ $k === $first ? 'on' : '' }}" data-tab="{{ $k }}" role="tab" aria-selected="{{ $k === $first ? 'true' : 'false' }}">
      <span class="l">{{ $label }}</span>
      <span class="v">{{ $value === null ? '–' : $fmt($value) }}</span>
      @if ($c !== null)
        <span class="d {{ $c < 0 ? 'down' : ($c === 0 ? 'flat' : '') }}" title="par rapport aux {{ $days === 365 ? '365' : $days }} jours d'avant">{{ $c > 0 ? '+' : ($c < 0 ? '−' : '') }}{{ abs($c) }} %</span>
      @endif
      @if ($series)
        <svg viewBox="0 0 72 26" aria-hidden="true"><polyline fill="none" stroke="#7c5cff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="{{ $spark($series) }}"/></svg>
      @endif
    </button>
  @endforeach
</div>

<div class="carte">
  {{-- Visiteurs uniques --}}
  <div data-panel="kpi:visits" @if ($first !== 'visits') hidden @endif>
    <h2>Visiteurs uniques par jour</h2>
    @if ($ok)
      <div class="s">{{ $fmt($usage['visits']) }} au total {{ $period }} · {{ $fmt($usage['visits_today']) }} aujourd'hui · {{ $fmt($usage['visits_average']) }} par jour en moyenne</div>
      @include('admin._bars', ['series' => $usage['visits_days'], 'unit' => 'visiteur(s)', 'title' => 'Visiteurs uniques par jour'])
      <div class="note">Une personne est comptée une fois par jour, sans cookie. Sur 7 ou 30 jours, c'est l'addition des visiteurs de chaque jour.</div>
    @else
      <div class="errbox">{{ $usage['error'] }}</div>
    @endif
  </div>

  {{-- Utilisateurs de l'appli --}}
  <div data-panel="kpi:app" hidden>
    @if ($ok)
      <div class="ctete">
        <div>
          <div data-panel="appc:jours"><h2>Utilisateurs de l'appli par jour</h2><div class="s">{{ $fmt($usage['sum']) }} au total {{ $period }} · {{ $fmt($usage['today']) }} aujourd'hui · record : {{ $fmt($usage['max']) }}{{ $usage['max_day'] ? ' le '.$date($usage['max_day']) : '' }}</div></div>
          <div data-panel="appc:inst" hidden><h2>Nouvelles installations par jour</h2><div class="s">{{ $fmt($usage['installs']) }} {{ $period }} : personnes qui ont ouvert l'app pour la toute première fois</div></div>
        </div>
        <div class="seg" data-tabs="appc"><button type="button" class="on" data-tab="jours">Ouvertures</button><button type="button" data-tab="inst">Installations</button></div>
      </div>
      <div data-panel="appc:jours">@include('admin._bars', ['series' => $usage['days'], 'unit' => 'personne(s)', 'title' => 'Utilisateurs de l\'appli par jour'])</div>
      <div data-panel="appc:inst" hidden>@include('admin._bars', ['series' => $usage['installs_days'], 'unit' => 'installation(s)', 'title' => 'Nouvelles installations par jour'])</div>
      <div class="note">L'app envoie au plus un signal par jour, sans savoir qui l'envoie. Sur 7 ou 30 jours, c'est donc l'addition des personnes de chaque jour : quelqu'un qui ouvre l'app tous les jours compte 7 fois sur la semaine. Une première ouverture compte aussi comme une ouverture.</div>
    @else
      <h2>Utilisateurs de l'appli par jour</h2>
      <div class="errbox">{{ $usage['error'] }}</div>
    @endif
  </div>

  {{-- Images converties --}}
  <div data-panel="kpi:images" hidden>
    <h2>Images converties par jour</h2>
    @if ($ok)
      <div class="s">{{ $fmt($usage['images']) }} au total {{ $period }} · {{ $fmt($usage['images_today']) }} aujourd'hui · {{ $fmt($usage['images_site']) }} sur le site, {{ $fmt($usage['images_app']) }} dans l'appli</div>
      @include('admin._bars', ['series' => $usage['images_days'], 'unit' => 'image(s)', 'title' => 'Images converties par jour'])
      <div class="note">Images et PDF téléchargés après conversion, sur le site ou dans l'app Windows.</div>
    @else
      <div class="errbox">{{ $usage['error'] }}</div>
    @endif
  </div>

  {{-- Téléchargements --}}
  <div data-panel="kpi:downloads" @if ($first !== 'downloads') hidden @endif>
    <h2>Téléchargements par jour</h2>
    @if ($daily['first'] && ! array_filter($daily['days'], fn ($v) => $v !== null))
      <div class="s">{{ $dl === null ? '' : $fmt($dl).' ' }}{{ $dlHint }}</div>
      <div class="vide">Premier relevé fait le {{ $date($daily['first']) }} : les téléchargements par jour apparaîtront à partir du jour suivant (GitHub ne donne qu'un total, il faut deux relevés pour voir la différence).</div>
    @elseif ($daily['first'])
      <div class="s">{{ $fmt($daily['total']) }} {{ $period }} (jours connus) · relevés quotidiens depuis le {{ $date($daily['first']) }}</div>
      @include('admin._bars', ['series' => $daily['days'], 'unit' => 'téléchargement(s)', 'title' => 'Téléchargements par jour'])
      <div class="note">PressGo_Setup.exe : un téléchargement n'est pas forcément installé. GitHub donne seulement un total par version : le site note ce total chaque jour et fait la différence. Les jours avant le premier relevé sont en pointillés.@if (! $daily['complete'] && ! isset($gh['error'])) La tuile compte les téléchargements {{ $dlHint }}@endif</div>
    @else
      <div class="vide">Pas encore de relevé : GitHub ne répond pas pour le moment. Le premier relevé se fera à la prochaine visite de cette page.</div>
      @if (isset($gh['error']))<div class="errbox">{{ $gh['error'] }}</div>@endif
    @endif
  </div>
</div>

<div class="deux">
  {{-- ───────── Répartitions ───────── --}}
  <div class="carte">
    <div class="onglets" data-tabs="rep" role="tablist">
      <button type="button" class="on" data-tab="choix">Par choix</button>
      <button type="button" data-tab="ou">Site / appli</button>
      <button type="button" data-tab="facon">Par façon de les recevoir</button>
      <button type="button" data-tab="pays">Pays</button>
      <button type="button" data-tab="app">Appli Windows</button>
    </div>
    @if ($ok)
      <div data-panel="rep:choix">
        @if ($usage['intents']) {!! $barres($usage['intents']) !!} @else <div class="vide">{{ $none }}</div> @endif
        <div class="note">Images converties {{ $period }}, selon le choix fait sur l'accueil.</div>
      </div>
      <div data-panel="rep:ou" hidden>
        @if ($usage['images']) {!! $barres(['Sur le site' => $usage['images_site'], 'Dans l\'appli Windows' => $usage['images_app']]) !!} @else <div class="vide">{{ $none }}</div> @endif
        <div class="note">Sur le site : dans le navigateur. Dans l'appli : sur le PC, sans navigateur.</div>
      </div>
      <div data-panel="rep:facon" hidden>
        @if ($usage['methods']) {!! $barres($usage['methods']) !!} @else <div class="vide">{{ $none }}</div> @endif
        <div class="note">Compté une fois par téléchargement, quel que soit le nombre d'images.</div>
      </div>
      <div data-panel="rep:pays" hidden>
        @php $countries = collect($usage['countries'])->pluck('count', 'name')->all(); @endphp
        @if ($countries) {!! $barres($countries) !!} @else <div class="vide">{{ $none }}</div> @endif
        <div class="note">Tous les signaux confondus (visites, lancements, images).</div>
      </div>
    @else
      @foreach (['choix', 'ou', 'facon', 'pays'] as $t)
        <div data-panel="rep:{{ $t }}" @if ($t !== 'choix') hidden @endif><div class="errbox" style="margin-top:0">{{ $usage['error'] }}</div></div>
      @endforeach
    @endif
    {{-- du téléchargement à l'utilisation --}}
    @php
      $inst = $ok ? $usage['installs'] : null;
      $avg = $ok ? $usage['average'] : null;
      $d30 = $ok ? ($usage30['days'] ?? $usage['days']) : [];
      $a7 = Stats::lastDays($d30, 7);
      $a30 = Stats::lastDays($d30, 30);
    @endphp
    <div data-panel="rep:app" hidden>
      <div class="ver"><span>Téléchargements</span><small><b>{{ $dl === null ? '–' : $fmt($dl) }}</b> · {{ $dlHint }}</small></div>
      <div class="ver"><span>Installations</span><small><b>{{ $inst === null ? '–' : $fmt($inst) }}</b> premières ouvertures {{ $period }}@if ($dl && $inst !== null) · {{ $fmt(round($inst / $dl * 100)) }} % des téléchargements @endif</small></div>
      <div class="ver"><span>Utilisateurs de l'appli</span><small><b>{{ $avg === null ? '–' : $fmt($avg) }}</b> par jour en moyenne {{ $period }}</small></div>
      @if ($ok)
        <div class="ver"><span>Aujourd'hui</span><small><b>{{ $fmt($usage['today']) }}</b> personnes ont ouvert l'app</small></div>
        <div class="ver"><span>7 derniers jours</span><small><b>{{ $fmt($a7) }}</b> · soit {{ $fmt(round($a7 / 7, 1)) }} par jour</small></div>
        <div class="ver"><span>30 derniers jours</span><small><b>{{ $fmt($a30) }}</b> · soit {{ $fmt(round($a30 / 30, 1)) }} par jour</small></div>
      @endif
      <div class="note">Une personne qui ouvre l'app plusieurs fois le même jour compte une fois. Un téléchargement n'est pas forcément installé.</div>
    </div>
  </div>

  {{-- ───────── Versions de l'appli ───────── --}}
  <div class="carte">
    <div class="onglets"><button type="button" class="on">Versions de l'appli</button></div>
    @php
      // versions publiées sur GitHub (téléchargements) et versions qui envoient des signaux (jours d'utilisation)
      $vers = [];
      foreach (isset($gh['error']) ? [] : collect($gh['releases'])->take(20) as $r) {
          $vers[ltrim($r['tag'], 'vV')] = ['tag' => $r['tag'], 'downloads' => $r['downloads'], 'uses' => null];
      }
      foreach ($ok ? $usage['versions'] : [] as $v => $n) {
          $key = ltrim($v, 'vV');
          $vers[$key] = ($vers[$key] ?? ['tag' => $v, 'downloads' => null]) + ['uses' => null];
          $vers[$key]['uses'] = $n;
      }
      uksort($vers, fn ($a, $b) => version_compare($b, $a));
      $latest = isset($gh['error']) ? null : ($gh['latest'] ?? null);
    @endphp
    @if (isset($gh['error']))
      <div class="errbox" style="margin-top:0">{{ $gh['error'] }}</div>
    @endif
    @if ($vers)
      <div class="liste">
        @foreach ($vers as $v)
          <div class="ver">
            <span>{{ $v['tag'] }}@if ($latest && $latest['tag'] === $v['tag'])<span class="pastille">dernière</span>@endif</span>
            <small>{{ collect([$v['uses'] !== null ? $fmt($v['uses']).' jours d\'utilisation' : null, $v['downloads'] !== null ? $fmt($v['downloads']).' téléch.' : null])->filter()->implode(' · ') }}</small>
          </div>
        @endforeach
      </div>
    @elseif (! isset($gh['error']))
      <div class="vide">Aucune version publiée.</div>
    @endif
    @if ($latest)
      <div class="ver" style="border-top:1px solid var(--line)"><span>Dernière version</span><small>{{ $latest['tag'] }}, publiée le {{ $date($latest['date']) }}</small></div>
      <div class="ver"><span>Installateurs téléchargés</span><small><b>{{ $fmt($gh['downloads']) }}</b> {{ $gh['zero_at'] ? 'depuis la remise à zéro du '.$date($gh['zero_at']) : 'depuis la première version' }}</small></div>
    @endif
    <div class="note">Jours d'utilisation {{ $period }} : une personne qui ouvre l'app 3 jours compte 3. Téléchargements de PressGo_Setup.exe d'après GitHub, toutes périodes confondues.</div>
  </div>
</div>

<p class="note">Chiffres anonymes du compteur du site et de l'app (GoatCounter) et de GitHub, relus toutes les 10 minutes. Ceux qui ont coupé le comptage (FAQ du site) ou activé « Ne pas me suivre » ne sont pas comptés : les vrais chiffres sont un peu plus hauts.</p>
@endsection
