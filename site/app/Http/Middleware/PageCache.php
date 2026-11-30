<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cache des pages publiques : la page est construite une fois, puis servie telle quelle (sans base de données).
 * Elle est reconstruite toute seule quand le contenu change dans l'admin ou quand un fichier de resources/pages/ est modifié.
 *
 * Comme sur l'ancien nginx : le navigateur revérifie la page à chaque visite (« no-cache »),
 * et l'empreinte (ETag) évite de la retélécharger si elle n'a pas changé.
 */
class PageCache
{
    public function handle(Request $request, Closure $next): Response
    {
        // le contenu ne dépend pas des paramètres (« ?sujet=bug » est lu par la page elle-même) : une seule copie par adresse
        if (! $request->isMethod('GET') || ! config('site.page_cache', true)) {
            return $this->headers($request, $next($request));
        }

        $key = self::key($request);
        if ($html = Cache::store('file')->get($key)) {
            return $this->headers($request, response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8', 'X-Cache' => 'HIT']));
        }

        $response = $next($request);
        if ($response->getStatusCode() === 200 && str_contains((string) $response->headers->get('Content-Type'), 'text/html')) {
            Cache::store('file')->put($key, $response->getContent(), now()->addDay());
            $response->headers->set('X-Cache', 'MISS');
        }

        return $this->headers($request, $response);
    }

    private function headers(Request $request, Response $response): Response
    {
        if ($response->getStatusCode() !== 200) {
            $response->headers->set('Cache-Control', 'no-store');

            return $response;
        }
        $response->headers->set('Cache-Control', 'no-cache');
        $content = $response->getContent();
        if (is_string($content) && $content !== '') {
            $response->setEtag(md5($content));
            // page inchangée depuis la dernière visite : réponse vide « 304 », le navigateur garde sa copie
            $response->isNotModified($request);
        }

        return $response;
    }

    /**
     * Clé = adresse du site (APP_URL, jamais celle demandée) + chemin
     * + version du contenu + date des fichiers de page : tout changement donne une nouvelle page.
     */
    public static function key(Request $request): string
    {
        $stamp = Cache::store('file')->get('site:version', 0);
        foreach (array_merge(glob(resource_path('pages/*.html')) ?: [], glob(resource_path('pages/en/*.html')) ?: []) as $f) {
            $stamp .= '|'.filemtime($f);
        }

        // getPathInfo() garde la barre finale : « /en » (redirigé vers « /en/ ») et « /en/ » ont chacun leur copie
        return 'page:'.md5(rtrim((string) config('app.url'), '/').'/'.ltrim($request->getPathInfo(), '/').'|'.$stamp);
    }

    /** À appeler quand le contenu du site change (admin → Contenu). */
    public static function flush(): void
    {
        Cache::store('file')->forever('site:version', (int) Cache::store('file')->get('site:version', 0) + 1);
    }
}
