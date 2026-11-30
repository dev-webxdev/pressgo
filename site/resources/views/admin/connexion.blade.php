@extends('admin.layout')

@section('title', 'Connexion')

@section('style')
  .login { max-width: 400px; margin: 10vh auto 0; text-align: center; }
  .login > img { width: 72px; height: 72px; border-radius: 16px; filter: drop-shadow(0 14px 30px rgba(139,92,246,.4)); }
  .login h1 { font-size: 30px; font-weight: 900; letter-spacing: -.04em; margin: 14px 0 6px; }
  .login p { color: var(--muted); margin: 0 0 22px; }
  .login form { display: grid; gap: 10px; text-align: left; }
  .login label.l { font-size: 13px; font-weight: 600; color: #cfcfcf; display: grid; gap: 5px; }
  .remember { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--muted); }
  .remember input { accent-color: var(--accent); }
  .err { color: #ddd6fe; background: rgba(139,92,246,.1); border: 1px solid rgba(139,92,246,.35); border-radius: 6px; padding: 9px 12px; font-size: 13.5px; }
  .login .btn { justify-content: center; padding: 11px; margin-top: 4px; }
  .back { display: inline-block; margin-top: 22px; color: var(--faint); font-size: 13px; }
@endsection

@section('content')
<div class="login">
  <img src="/icon.svg" alt="">
  <h1>Espace admin</h1>
  <p>Images converties, visites et téléchargements de PressGo.</p>
  <form method="POST" action="{{ route('admin.login.post') }}">
    @csrf
    @if ($errors->any())
      <div class="err">{{ $errors->first() }}</div>
    @endif
    <label class="l">Adresse e-mail
      <input class="input" type="email" name="email" value="{{ old('email') }}" required autofocus autocomplete="username">
    </label>
    <label class="l">Mot de passe
      <input class="input" type="password" name="password" required autocomplete="current-password">
    </label>
    <label class="remember"><input type="checkbox" name="remember" value="1"> Rester connecté sur cet ordinateur</label>
    <button class="btn" type="submit">Se connecter</button>
  </form>
  <a class="back" href="/">← Retour au site</a>
</div>
@endsection
