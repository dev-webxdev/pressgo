@extends('admin.layout')

@section('title', 'Boîte de réception')

@use('App\Models\Message')
@use('Illuminate\Support\Str')
@php
  $when = fn ($d) => $d->copy()->setTimezone(config('app.timezone'))->locale('fr')->isoFormat($d->isCurrentYear() ? 'D MMM, HH:mm' : 'D MMM YYYY');
  $pills = [
      'tout' => 'Tout'.($filter === 'tout' ? ' ('.$items->total().')' : ''),
      'non-lus' => 'Non lus ('.$unread.')',
      'site' => 'Messages du site ('.$msgCount.')',
      'github' => 'Bugs GitHub'.($openCount !== null ? ' ('.$openCount.' ouverts)' : ''),
  ];
@endphp

@section('style')
  .filtres { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
  .filtres a { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 4px 12px; font-size: 12.5px; color: var(--txt2); font-weight: 500; transition: border-color .15s; }
  .filtres a:hover { border-color: var(--line2); color: var(--txt); }
  .filtres a.on { background: #111; color: #fff; border-color: #111; }
  .fins { display: flex; gap: 6px 14px; flex-wrap: wrap; align-items: center; margin: -2px 0 14px; font-size: 12.5px; color: var(--txt3); }
  .fins a { color: var(--txt2); }
  .fins a:hover { color: var(--txt); }
  .fins a.on { color: var(--txt); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .msg { display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; gap: 12px; align-items: start; background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; margin-bottom: 8px; transition: border-color .2s, transform .2s; animation: apparait .3s ease both; }
  .msg:hover { border-color: var(--line2); }
  .msg.nv { box-shadow: inset 3px 0 0 var(--acc); }
  .type { font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; white-space: nowrap; justify-self: start; }
  .t-bug { background: #fef2f2; color: #dc2626; }
  .t-idee { background: #f0fdf4; color: var(--ok); }
  .t-question { background: #eff6ff; color: #2563eb; }
  .t-autre { background: #fdf4ff; color: #a21caf; }
  .t-gh { background: #f4f4f5; color: #3f3f46; }
  .msg b { display: block; font-weight: 600; font-size: 13.5px; overflow-wrap: anywhere; }
  .msg.nv b { color: #000; }
  .msg p { margin: 2px 0 0; color: var(--txt2); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .msg small { display: flex; flex-wrap: wrap; gap: 4px 10px; color: var(--txt3); font-size: 12px; margin-top: 4px; }
  .msg .q { font-size: 12px; color: var(--txt3); white-space: nowrap; text-align: right; }
  .msg .q.nouveau { color: var(--acc); font-weight: 600; }
  .msg .q.en_cours { color: #d97706; font-weight: 500; }
  .msg .q.regle { color: var(--ok); font-weight: 500; }
  .lbl { display: inline-flex; align-items: center; gap: 4px; }
  .lbl i { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .pager { display: flex; gap: 8px; justify-content: center; align-items: center; margin-top: 16px; color: var(--txt3); font-size: 12.5px; }
  .vide-carte { background: #fff; border: 1px dashed var(--line2); border-radius: 12px; padding: 22px; text-align: center; color: var(--txt3); font-size: 13px; }
  @media (max-width: 620px) { .msg { grid-template-columns: 1fr; gap: 6px; } .msg .q { text-align: left; } }
@endsection

@section('content')
<div class="tete">
  <h1>Boîte de réception</h1>
  <span class="sp"></span>
  <form method="POST" action="{{ route('admin.inbox.refresh') }}">@csrf<button class="btn l sm" type="submit" title="Les bugs GitHub sont relus toutes les 10 minutes">Actualiser GitHub</button></form>
  <a class="btn l sm" href="https://github.com/{{ $repo }}/issues" target="_blank" rel="noopener">Ouvrir GitHub ↗</a>
</div>

<nav class="filtres" aria-label="Filtres">
  @foreach ($pills as $k => $l)
    <a href="{{ route('admin.inbox', $k === 'tout' ? [] : ['filtre' => $k]) }}" class="{{ $filter === $k ? 'on' : '' }}">{{ $l }}</a>
  @endforeach
</nav>

@if ($filter === 'site')
  {{-- filtres fins des messages : état et type --}}
  <div class="fins">
    <span>
      <a href="{{ route('admin.inbox', array_filter(['filtre' => 'site', 'type' => $type])) }}" class="{{ ! $status ? 'on' : '' }}">Tous les états</a>
      @foreach (Message::STATUSES as $k => $l)
        · <a href="{{ route('admin.inbox', array_filter(['filtre' => 'site', 'statut' => $k, 'type' => $type])) }}" class="{{ $status === $k ? 'on' : '' }}">{{ $l }} ({{ $statusCounts[$k] ?? 0 }})</a>
      @endforeach
    </span>
    <span>
      <a href="{{ route('admin.inbox', array_filter(['filtre' => 'site', 'statut' => $status])) }}" class="{{ ! $type ? 'on' : '' }}">Tous types</a>
      @foreach (Message::TYPES as $k => $l)
        · <a href="{{ route('admin.inbox', array_filter(['filtre' => 'site', 'statut' => $status, 'type' => $k])) }}" class="{{ $type === $k ? 'on' : '' }}">{{ $l }}</a>
      @endforeach
    </span>
  </div>
@endif

@if ($ghError)
  <div class="errbox" style="margin:0 0 12px">Bugs GitHub : {{ $ghError }}</div>
@endif

@forelse ($items as $it)
  @if ($it['kind'] === 'message')
    @php $m = $it['m']; @endphp
    <a class="msg {{ $m->status === 'nouveau' ? 'nv' : '' }}" href="{{ route('admin.messages.show', $m) }}" style="animation-delay:{{ min($loop->index * .02, .3) }}s">
      <span class="type t-{{ array_key_exists($m->type, Message::TYPES) ? $m->type : 'autre' }}">{{ $m->typeLabel() }}</span>
      <div>
        <b>{{ $m->title ?: Str::limit($m->body, 80) }}</b>
        <p>{{ $m->title ? Str::limit($m->body, 160) : ($m->email ?: 'sans e-mail') }}</p>
        <small><span>{{ $m->source() }}</span>@if ($m->browser())<span>{{ $m->browser() }}</span>@endif<span>{{ $when($m->created_at) }}</span></small>
      </div>
      <span class="q {{ $m->status }}">{{ $m->statusLabel() }}</span>
    </a>
  @else
    <a class="msg {{ $it['open'] ? 'nv' : '' }}" href="{{ $it['url'] }}" target="_blank" rel="noopener" style="animation-delay:{{ min($loop->index * .02, .3) }}s">
      <span class="type t-gh">GitHub #{{ $it['number'] }}</span>
      <div>
        <b>{{ $it['title'] }}</b>
        <small>
          <span>{{ $it['open'] ? 'ouvert le' : 'fermé le' }} {{ $it['date']->locale('fr')->isoFormat('D MMM YYYY') }}{{ $it['author'] ? ' par '.$it['author'] : '' }}</span>
          <span>{{ $it['comments'] }} commentaire{{ $it['comments'] > 1 ? 's' : '' }}</span>
          @foreach ($it['labels'] as $l)
            <span class="lbl"><i style="background:#{{ $l['color'] }}"></i>{{ $l['name'] }}</span>
          @endforeach
        </small>
      </div>
      <span class="q">{{ $it['open'] ? 'Voir ↗' : 'Fermé' }}</span>
    </a>
  @endif
@empty
  <div class="vide-carte">
    @if ($filter === 'non-lus')
      Rien à lire : tout est traité.
    @elseif ($filter === 'github')
      {{ $ghError ? 'Les bugs GitHub ne sont pas disponibles pour le moment.' : 'Aucun bug sur GitHub. Tout va bien !' }}
    @elseif ($filter === 'site')
      {{ $status || $type ? 'Aucun message avec ce filtre.' : 'Aucun message pour le moment. Ils arriveront ici dès qu’un visiteur utilisera le formulaire du site.' }}
    @else
      La boîte est vide pour le moment.
    @endif
  </div>
@endforelse

@if ($items->hasPages())
  <div class="pager">
    @if ($items->previousPageUrl())<a class="btn l sm" href="{{ $items->previousPageUrl() }}">← Plus récents</a>@endif
    <span>Page {{ $items->currentPage() }} sur {{ $items->lastPage() }}</span>
    @if ($items->nextPageUrl())<a class="btn l sm" href="{{ $items->nextPageUrl() }}">Plus anciens →</a>@endif
  </div>
@endif

<p class="note">Messages envoyés avec « Nous écrire » (site et app Windows) et bugs du dépôt public {{ $repo }} : ouverts, et fermés récemment. Un trait violet signale un message pas encore lu ou un bug encore ouvert.</p>
@endsection
