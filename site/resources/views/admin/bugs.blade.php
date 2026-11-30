@extends('admin.layout')

@section('title', 'Bugs')

@section('style')
  .list { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; }
  .issue { display: grid; grid-template-columns: 1fr auto; gap: 14px; align-items: center; background: var(--card); border-radius: var(--radius); padding: 13px 16px; }
  .issue > div { min-width: 0; }
  .issue .t { font-weight: 700; overflow-wrap: anywhere; }
  .issue .t small { color: var(--faint); font-weight: 600; margin-right: 6px; }
  .issue .meta { color: var(--faint); font-size: 12.5px; margin-top: 4px; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  .lbl { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 700; color: #ddd; background: var(--card2); padding: 2px 8px; border-radius: 10px; }
  .lbl i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; background: var(--ok); margin-right: 8px; }
  .dot.closed { background: #8b6cff; }
  @media (max-width: 620px) { .issue { grid-template-columns: 1fr; gap: 10px; } .issue .btn { justify-self: start; } }
@endsection

@section('content')
<div class="top">
  <h1>Bugs signalés sur GitHub</h1>
  <span class="sp"></span>
  <form method="POST" action="{{ route('admin.bugs.refresh') }}">@csrf<button class="btn ghost" type="submit">Actualiser</button></form>
  <a class="btn" href="https://github.com/{{ $repo }}/issues" target="_blank" rel="noopener">Ouvrir sur GitHub</a>
</div>
<p class="lead">Les « issues » du dépôt public {{ $repo }}. La liste est relue toutes les 10 minutes.</p>

<div class="seg">
  <a href="{{ route('admin.bugs') }}" class="{{ $state === 'open' ? 'on' : '' }}">Ouverts{{ $openCount !== null ? ' ('.$openCount.')' : '' }}</a>
  <a href="{{ route('admin.bugs', ['etat' => 'fermes']) }}" class="{{ $state === 'closed' ? 'on' : '' }}">Fermés récemment</a>
</div>

@if (isset($list['error']))
  <div class="errbox" style="margin-top:14px">{{ $list['error'] }}</div>
@else
  <div class="list">
    @forelse ($list['issues'] as $i)
      <div class="issue">
        <div>
          <div class="t"><span class="dot {{ $state }}"></span><small>#{{ $i['number'] }}</small>{{ $i['title'] }}</div>
          <div class="meta">
            <span>{{ $state === 'closed' && $i['closed_at'] ? 'fermé le '.\Illuminate\Support\Carbon::parse($i['closed_at'])->setTimezone(config('app.timezone'))->locale('fr')->isoFormat('D MMM YYYY') : 'ouvert le '.\Illuminate\Support\Carbon::parse($i['created_at'])->setTimezone(config('app.timezone'))->locale('fr')->isoFormat('D MMM YYYY') }}{{ $i['author'] ? ' par '.$i['author'] : '' }}</span>
            <span>{{ $i['comments'] }} commentaire{{ $i['comments'] > 1 ? 's' : '' }}</span>
            @foreach ($i['labels'] as $l)
              <span class="lbl"><i style="background:#{{ $l['color'] }}"></i>{{ $l['name'] }}</span>
            @endforeach
          </div>
        </div>
        <a class="btn ghost sm" href="{{ $i['url'] }}" target="_blank" rel="noopener">Ouvrir sur GitHub</a>
      </div>
    @empty
      <div class="card empty">{{ $state === 'open' ? 'Aucun bug ouvert. Tout va bien !' : 'Aucun bug fermé pour le moment.' }}</div>
    @endforelse
  </div>
@endif
@endsection
