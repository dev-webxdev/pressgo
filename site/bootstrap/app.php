<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // relais de confiance (Cloudflare…) : la liste vient de TRUSTED_PROXIES (config/trustedproxy.php),
        // lue à chaque requête pour rester valable avec « config:cache ». Sans elle, aucun en-tête X-Forwarded-* n'est cru.
        $middleware->trustProxies(
            headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_HOST
                | Request::HEADER_X_FORWARDED_PORT | Request::HEADER_X_FORWARDED_PROTO,
        );

        // formulaire public anonyme (protégé par un champ piège et une limite d'envois) :
        // pas de jeton, sinon une page restée ouverte longtemps (ou l'app Windows) ne pourrait plus envoyer
        $middleware->validateCsrfTokens(except: ['contact']);

        // en-têtes de sécurité (CSP…) sur toutes les réponses de Laravel ; les fichiers (js, css…) ont les leurs dans nginx
        $middleware->append(\App\Http\Middleware\SecurityHeaders::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
