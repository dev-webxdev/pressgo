@extends('admin.layout')

@section('title', 'Messages')

@use('App\Models\Message')

@section('style')
  .list { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; }
  .msg { display: grid; grid-template-columns: 74px 1fr auto; gap: 14px; align-items: center; background: var(--card); border-radius: var(--radius); padding: 13px 16px; text-decoration: none; border-left: 3px solid transparent; }
  .msg:hover { background: #1b1b1b; }
  .msg.new { border-left-color: var(--accent); }
  .msg .t { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .msg.new .t { color: #fff; }
  .msg .ex { color: var(--muted); font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .msg .meta { color: var(--faint); font-size: 12.5px; text-align: right; white-space: nowrap; }
  .msg > div { min-width: 0; }
  .tag { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; padding: 3px 7px; border-radius: 4px; background: var(--card2); color: #ccc; text-align: center; }
  .tag.bug { background: var(--accent-soft); color: var(--accent); }
  .tag.idee { background: rgba(255, 200, 60, .14); color: #ffc83c; }
  .tag.question { background: rgba(80, 170, 255, .14); color: #6cb8ff; }
  .st { display: inline-block; font-size: 12px; font-weight: 700; margin-top: 3px; }
  .st.nouveau { color: var(--accent); } .st.en_cours { color: #ffc83c; } .st.regle { color: var(--ok); }
  .filters { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-top: 4px; }
  .pager { display: flex; gap: 8px; justify-content: center; margin-top: 18px; color: var(--muted); font-size: 13.5px; align-items: center; }
  @media (max-width: 620px) { .msg { grid-template-columns: 1fr; gap: 6px; } .msg .meta { text-align: left; } .msg .tag { justify-self: start; } }
@endsection

@section('content')
<div class="top"><h1>Messages du site</h1></div>
<p class="lead">Ce que les gens envoient avec la page « Nous écrire », depuis le site ou l'app Windows.</p>

<div class="filters">
  <div class="seg">
    <a href="{{ route('admin.messages', array_filter(['type' => $type])) }}" class="{{ ! $status ? 'on' : '' }}">Tous ({{ $counts->sum() }})</a>
    @foreach (Message::STATUSES as $k => $l)
      <a href="{{ route('admin.messages', array_filter(['statut' => $k, 'type' => $type])) }}" class="{{ $status === $k ? 'on' : '' }}">{{ $l }} ({{ $counts[$k] ?? 0 }})</a>
    @endforeach
  </div>
  <div class="seg">
    <a href="{{ route('admin.messages', array_filter(['statut' => $status])) }}" class="{{ ! $type ? 'on' : '' }}">Tous types</a>
    @foreach (Message::TYPES as $k => $l)
      <a href="{{ route('admin.messages', array_filter(['statut' => $status, 'type' => $k])) }}" class="{{ $type === $k ? 'on' : '' }}">{{ $l }}</a>
    @endforeach
  </div>
</div>

<div class="list">
  @forelse ($messages as $m)
    <a class="msg {{ $m->status === 'nouveau' ? 'new' : '' }}" href="{{ route('admin.messages.show', $m) }}">
      <span class="tag {{ $m->type }}">{{ $m->typeLabel() }}</span>
      <div>
        <div class="t">{{ $m->title ?: \Illuminate\Support\Str::limit($m->body, 80) }}</div>
        <div class="ex">{{ $m->title ? \Illuminate\Support\Str::limit($m->body, 140) : ($m->email ?: 'sans e-mail') }}</div>
      </div>
      <div class="meta">{{ $m->created_at->locale('fr')->isoFormat('D MMM YYYY, HH:mm') }}<br><span class="st {{ $m->status }}">{{ $m->statusLabel() }}</span></div>
    </a>
  @empty
    <div class="card empty">{{ $status || $type ? 'Aucun message avec ce filtre.' : 'Aucun message pour le moment. Ils arriveront ici dès qu\'un visiteur utilisera le formulaire du site.' }}</div>
  @endforelse
</div>

@if ($messages->hasPages())
  <div class="pager">
    @if ($messages->previousPageUrl())<a class="btn ghost sm" href="{{ $messages->previousPageUrl() }}">← Plus récents</a>@endif
    <span>Page {{ $messages->currentPage() }} sur {{ $messages->lastPage() }}</span>
    @if ($messages->nextPageUrl())<a class="btn ghost sm" href="{{ $messages->nextPageUrl() }}">Plus anciens →</a>@endif
  </div>
@endif
@endsection
