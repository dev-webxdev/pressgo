{{-- Bandeau d'annonce (réglé dans l'admin, « Contenu du site »). Le visiteur peut le fermer (common.js), il ne revient pas (theme.js). --}}
@php
  $bnText = trim($banner['text'] ?? '');
  $bnLink = \App\Support\SiteContent::safeUrl($banner['link'] ?? null);
  $bnId = substr(md5($bnText.'|'.$bnLink), 0, 10);
@endphp
@if (! empty($banner['on']) && $bnText !== '')
<style>html[data-bnx="{{ $bnId }}"] #pg-bn{display:none}</style>
<div class="pg-bn {{ ($banner['style'] ?? 'info') === 'warning' ? 'warning' : 'info' }}" id="pg-bn" data-id="{{ $bnId }}" role="region" aria-label="{{ ! empty($en) ? 'Announcement' : 'Annonce' }}">
  @if ($bnLink)<a href="{{ $bnLink }}" rel="noopener"><u>{{ $bnText }}</u> <b aria-hidden="true">→</b></a>@else<span>{{ $bnText }}</span>@endif
  <button type="button" class="pg-bn-x" aria-label="{{ ! empty($en) ? 'Close the announcement' : 'Fermer l\'annonce' }}" title="{{ ! empty($en) ? 'Close' : 'Fermer' }}">×</button>
</div>
@endif
