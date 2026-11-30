@extends('admin.layout')

@section('title', 'Message')

@use('App\Models\Message')

@section('style')
  .back { color: var(--muted); text-decoration: none; font-weight: 700; font-size: 13.5px; }
  .back:hover { color: #fff; }
  .grid { display: grid; grid-template-columns: 1fr 300px; gap: 10px; margin-top: 14px; align-items: start; }
  @media (max-width: 820px) { .grid { grid-template-columns: 1fr; } }
  .card h2 { font-size: 21px; margin: 0 0 12px; overflow-wrap: anywhere; }
  .body { white-space: pre-wrap; overflow-wrap: anywhere; color: #e6e6e6; font-size: 15px; }
  .facts { display: grid; gap: 10px; font-size: 13.5px; }
  .facts div { display: grid; gap: 1px; }
  .facts b { color: var(--muted); font-size: 11.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
  .facts span { overflow-wrap: anywhere; }
  .tag { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; padding: 3px 7px; border-radius: 4px; background: var(--card2); color: #ccc; }
  .tag.bug { background: var(--accent-soft); color: var(--accent); }
  .tag.idee { background: rgba(255, 200, 60, .14); color: #ffc83c; }
  .tag.question { background: rgba(80, 170, 255, .14); color: #6cb8ff; }
  .states { display: flex; gap: 6px; flex-wrap: wrap; }
  .states button { border: 1px solid var(--line); background: transparent; color: #ccc; border-radius: 4px; padding: 7px 12px; font-weight: 700; font-size: 13px; cursor: pointer; }
  .states button:hover { border-color: #666; color: #fff; }
  .states button.on { background: #fff; color: #000; border-color: #fff; }
  textarea.input { min-height: 110px; resize: vertical; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .errline { color: #ddd6fe; font-size: 13px; margin-top: 6px; }
@endsection

@section('content')
<a class="back" href="{{ route('admin.messages') }}">← Tous les messages</a>

<div class="grid">
  <div>
    <div class="card">
      <span class="tag {{ $message->type }}">{{ $message->typeLabel() }}</span>
      <h2 style="margin-top:10px">{{ $message->title ?: 'Sans titre' }}</h2>
      <div class="body">{{ $message->body ?: '(pas de texte)' }}</div>
      <div class="acts">
        @if ($message->mailto())
          <a class="btn" href="{{ $message->mailto() }}">Répondre par e-mail</a>
        @else
          <span class="note" style="margin:0">Pas d'e-mail laissé : impossible de répondre.</span>
        @endif
      </div>
    </div>

    <div class="card">
      <h3>Note privée</h3>
      <form method="POST" action="{{ route('admin.messages.update', $message) }}">
        @csrf @method('PATCH')
        <textarea class="input" name="note" maxlength="5000" placeholder="Pour toi seulement : ce que tu as fait, la version qui corrige…">{{ old('note', $message->note) }}</textarea>
        @if ($errors->has('note'))<div class="errline">{{ $errors->first('note') }}</div>@endif
        <div class="acts"><button class="btn sm" type="submit">Enregistrer la note</button></div>
      </form>
    </div>
  </div>

  <div class="card">
    <h3>État</h3>
    <form method="POST" action="{{ route('admin.messages.update', $message) }}" class="states">
      @csrf @method('PATCH')
      @foreach (Message::STATUSES as $k => $l)
        <button type="submit" name="status" value="{{ $k }}" class="{{ $message->status === $k ? 'on' : '' }}">{{ $l }}</button>
      @endforeach
    </form>
    <div class="facts" style="margin-top:18px">
      <div><b>Reçu le</b><span>{{ $message->created_at->locale('fr')->isoFormat('dddd D MMMM YYYY [à] HH:mm') }}</span></div>
      <div><b>E-mail</b><span>{{ $message->email ?: 'non indiqué' }}</span></div>
      <div><b>Envoyé depuis</b><span>{{ $message->source() }}</span></div>
      <div><b>Navigateur</b><span title="{{ $message->user_agent }}">{{ $message->browser() ?: 'inconnu' }}</span></div>
    </div>
    <form method="POST" action="{{ route('admin.messages.destroy', $message) }}" style="margin-top:18px" data-confirm-title="Supprimer ce message ?" data-confirm-ok="Supprimer" data-confirm="Le message et ta note seront effacés pour de bon.">
      @csrf @method('DELETE')
      <button class="btn ghost sm" type="submit">Supprimer le message</button>
    </form>
  </div>
</div>
@endsection
