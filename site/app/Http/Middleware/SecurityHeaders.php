<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * En-têtes de sécurité des réponses de Laravel (pages, formulaire, admin).
 * Ce sont ceux de l'ancien nginx.conf du site statique ; les fichiers servis directement par nginx
 * (js, css, icône…) reçoivent les mêmes, réglés dans docker/nginx/.
 */
class SecurityHeaders
{
    /**
     * Pages publiques : la CSP de l'ancien site, sans changement.
     * 'unsafe-eval' : le décodeur HEIC (heic2any) crée du code à la volée. Aucun script dans la page elle-même.
     */
    public const CSP_SITE = "default-src 'self'; script-src 'self' 'unsafe-eval' blob:; worker-src 'self' blob:; "
        ."img-src 'self' blob: data: https://pressgo.goatcounter.com; "
        ."connect-src 'self' https://contact.webxdev.cloud https://pressgo.goatcounter.com https://api.github.com; "
        ."style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

    /** Espace admin : petits scripts et styles dans la page, police Inter de Google Fonts. */
    public const CSP_ADMIN = "default-src 'self'; script-src 'self' 'unsafe-inline'; "
        ."style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; "
        ."img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        $h = $response->headers;
        $h->set('Content-Security-Policy', $request->is('admin', 'admin/*') ? self::CSP_ADMIN : self::CSP_SITE);
        $h->set('Strict-Transport-Security', 'max-age=31536000');
        $h->set('X-Content-Type-Options', 'nosniff');
        $h->set('Referrer-Policy', 'no-referrer');
        $h->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
        $h->remove('X-Powered-By');
        header_remove('X-Powered-By');

        return $response;
    }
}
