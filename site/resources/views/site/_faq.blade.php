{{-- Questions de l'accueil. Le bouton « Ne pas compter mes visites » (lu par app.js) reste sous la question « compteur ». --}}
@php $countRow = '<p class="count-row"><span id="countState" class="muted"></span> <button type="button" class="ghost sm" id="countBtn"></button></p>'; @endphp
@foreach ($faq as $f)
    <details><summary>{{ $f['q'] }}</summary><p>{!! \App\Support\SiteContent::rich($f['a']) !!}</p>{!! ! empty($f['compteur']) ? $countRow : '' !!}</details>
@endforeach
@unless (collect($faq)->contains(fn ($f) => ! empty($f['compteur'])))
    {!! str_replace('<p class="count-row">', '<p class="count-row" hidden>', $countRow) !!}
@endunless
