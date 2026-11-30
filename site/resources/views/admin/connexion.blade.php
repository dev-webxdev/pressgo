@extends('admin.layout')

@section('title', 'Connexion')

@section('style')
  .login { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 24px 16px; animation: apparait .35s ease; }
  .login .box { width: min(380px, 100%); background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 28px 26px 24px; box-shadow: 0 20px 50px -30px rgba(0,0,0,.3); }
  .login .logo { padding: 0 0 18px; }
  .login .logo img { width: 30px; height: 30px; border-radius: 8px; }
  .login h1 { font-size: 20px; font-weight: 600; letter-spacing: -.02em; margin: 0 0 4px; }
  .login p { color: var(--txt2); margin: 0 0 20px; font-size: 13.5px; }
  .login form { display: grid; gap: 12px; }
  .login label.l { font-size: 12.5px; font-weight: 500; color: var(--txt2); display: grid; gap: 5px; }
  .remember { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--txt2); }
  .remember input { accent-color: var(--acc); }
  .err { color: #991b1b; background: #fef2f2; border: 1px solid #fecaca; border-radius: 9px; padding: 8px 12px; font-size: 13px; }
  .login .btn { justify-content: center; height: 38px; margin-top: 2px; }
  .back { display: block; text-align: center; margin-top: 16px; color: var(--txt3); font-size: 12.5px; }
  .back:hover { color: var(--txt); }
@endsection

@section('content')
<div class="login">
  <div class="box">
    <div class="logo"><img src="/icon.svg" alt="">PressGo <em>admin</em></div>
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
  </div>
  <a class="back" href="/">← Retour au site</a>
</div>
@endsection
