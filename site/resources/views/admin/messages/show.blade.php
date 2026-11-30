@extends('admin.layout')

@section('title', 'Message')

@use('App\Models\Message')

@section('style')
  .back { color: var(--txt2); font-weight: 500; font-size: 13px; display: inline-flex; align-items: center; gap: 6px; }
  .back:hover { color: var(--txt); }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 12px; margin-top: 10px; align-items: start; }
  .grid .carte { margin-top: 0; }
  .grid > div { display: grid; gap: 12px; min-width: 0; }
  @media (max-width: 820px) { .grid { grid-template-columns: 1fr; } }
  h1.titre { font-size: 18px; font-weight: 600; letter-spacing: -.02em; margin: 10px 0 10px; overflow-wrap: anywhere; }
  .body { white-space: pre-wrap; overflow-wrap: anywhere; color: #333; font-size: 14px; }
  .type { display: inline-block; font-size: 11px; font-weight: 600; border-radius: 6px; padding: 2px 8px; }
  .t-bug { background: #fef2f2; color: #dc2626; }
  .t-idee { background: #f0fdf4; color: var(--ok); }
  .t-question { background: #eff6ff; color: #2563eb; }
  .t-autre { background: #fdf4ff; color: #a21caf; }
  .lab { font-size: 11.5px; font-weight: 600; color: var(--txt3); text-transform: uppercase; letter-spacing: .06em; margin: 0 0 8px; }
  .facts { display: grid; gap: 10px; font-size: 13px; }
  .facts div { display: grid; gap: 1px; }
  .facts b { color: var(--txt3); font-size: 11.5px; font-weight: 500; }
  .facts span { overflow-wrap: anywhere; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; align-items: center; }
  .errline { color: var(--err); font-size: 12.5px; margin-top: 6px; }
@endsection

@section('content')
<a class="back" href="{{ route('admin.inbox') }}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>Boîte de réception</a>

<div class="grid">
  <div>
    <div class="carte">
      <span class="type t-{{ array_key_exists($message->type, Message::TYPES) ? $message->type : 'autre' }}">{{ $message->typeLabel() }}</span>
      <h1 class="titre">{{ $message->title ?: 'Sans titre' }}</h1>
      <div class="body">{{ $message->body ?: '(pas de texte)' }}</div>
      <div class="acts">
        @if ($message->mailto())
          <a class="btn" href="{{ $message->mailto() }}">Répondre par e-mail</a>
        @else
          <span class="s">Pas d'e-mail laissé : impossible de répondre.</span>
        @endif
      </div>
    </div>

    <div class="carte">
      <div class="lab">Note privée</div>
      <form method="POST" action="{{ route('admin.messages.update', $message) }}">
        @csrf @method('PATCH')
        <textarea class="input" name="note" maxlength="5000" rows="4" placeholder="Pour toi seulement : ce que tu as fait, la version qui corrige…">{{ old('note', $message->note) }}</textarea>
        @if ($errors->has('note'))<div class="errline">{{ $errors->first('note') }}</div>@endif
        <div class="acts" style="margin-top:10px"><button class="btn sm" type="submit">Enregistrer la note</button></div>
      </form>
    </div>
  </div>

  <div class="carte">
    <div class="lab">État</div>
    <form method="POST" action="{{ route('admin.messages.update', $message) }}" class="seg" style="display:flex">
      @csrf @method('PATCH')
      @foreach (Message::STATUSES as $k => $l)
        <button type="submit" name="status" value="{{ $k }}" class="{{ $message->status === $k ? 'on' : '' }}" style="flex:1">{{ $l }}</button>
      @endforeach
    </form>
    <div class="s" style="margin-top:6px">« Nouveau » = pas encore lu.</div>
    <div class="facts" style="margin-top:16px">
      <div><b>Reçu le</b><span>{{ $message->created_at->locale('fr')->isoFormat('dddd D MMMM YYYY [à] HH:mm') }}</span></div>
      <div><b>E-mail</b><span>{{ $message->email ?: 'non indiqué' }}</span></div>
      <div><b>Envoyé depuis</b><span>{{ $message->source() }}</span></div>
      <div><b>Navigateur</b><span title="{{ $message->user_agent }}">{{ $message->browser() ?: 'inconnu' }}</span></div>
    </div>
    <form method="POST" action="{{ route('admin.messages.destroy', $message) }}" style="margin-top:18px" data-confirm-title="Supprimer ce message ?" data-confirm-ok="Supprimer" data-confirm="Le message et ta note seront effacés pour de bon.">
      @csrf @method('DELETE')
      <button class="btn l sm dgr" type="submit">Supprimer le message</button>
    </form>
  </div>
</div>
@endsection
