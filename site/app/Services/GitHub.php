<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Lecture du dépôt public de PressGo sur GitHub (versions, bugs signalés).
 * Sans clé, GitHub limite à 60 demandes par heure : les réponses sont gardées 10 minutes,
 * et une clé facultative GITHUB_TOKEN (.env) relève la limite. La clé reste sur le serveur.
 */
class GitHub
{
    private const TTL = 600;

    public function repo(): string
    {
        return (string) config('services.github.releases');
    }

    /** Appel brut à l'API : ['data' => …] ou ['error' => …]. */
    public function get(string $path, array $query = []): array
    {
        $http = Http::acceptJson()->connectTimeout(3)->timeout(6)->withHeaders(['User-Agent' => 'PressGo-site']);
        if ($token = config('services.github.token')) {
            $http = $http->withToken($token);
        }
        try {
            $r = $http->get('https://api.github.com/repos/'.$this->repo().$path, $query);
        } catch (\Throwable $e) {
            return ['error' => 'GitHub ne répond pas pour le moment. Réessaie dans quelques minutes.'];
        }
        if (in_array($r->status(), [403, 429], true) && $r->header('x-ratelimit-remaining') === '0') {
            $reset = (int) $r->header('x-ratelimit-reset');
            $when = $reset ? ' Ça repart vers '.Carbon::createFromTimestamp($reset)->setTimezone(config('app.timezone'))->format('H:i').'.' : '';

            return ['error' => 'GitHub limite le nombre de demandes (60 par heure sans clé).'.$when.' Pour ne plus être bloqué, ajoute une clé GITHUB_TOKEN dans le fichier .env.', 'rate_limited' => true];
        }
        if ($r->status() === 401) {
            return ['error' => 'La clé GITHUB_TOKEN est refusée par GitHub : vérifie-la dans le fichier .env.'];
        }
        if ($r->status() === 404) {
            return ['error' => 'Dépôt GitHub introuvable ('.$this->repo().').'];
        }
        if (! $r->ok()) {
            return ['error' => 'GitHub a répondu '.$r->status().'.'];
        }

        return ['data' => $r->json()];
    }

    /** Le fichier est-il l'installateur de l'app (PressGo_Setup.exe) ? */
    public static function isInstaller(string $name): bool
    {
        return (bool) preg_match('/setup/i', $name);
    }


    /**
     * Bugs (issues) du dépôt, sans les demandes de fusion.
     * $state : open ou closed. Les erreurs sont gardées 2 minutes pour ne pas épuiser la limite.
     */
    public function issues(string $state = 'open'): array
    {
        $key = "github.issues.$state";
        if ($hit = Cache::get($key)) {
            return $hit;
        }
        $r = $this->get('/issues', ['state' => $state, 'per_page' => 100, 'sort' => $state === 'open' ? 'created' : 'updated', 'direction' => 'desc']);
        if (isset($r['error'])) {
            Cache::put($key, $r, 120);

            return $r;
        }
        $issues = collect($r['data'] ?? [])->reject(fn ($i) => isset($i['pull_request']))->map(fn ($i) => [
            'number' => $i['number'],
            'title' => (string) $i['title'],
            'url' => str_starts_with((string) ($i['html_url'] ?? ''), 'https://github.com/') ? $i['html_url'] : 'https://github.com/'.$this->repo().'/issues/'.$i['number'],
            'labels' => collect($i['labels'] ?? [])->map(fn ($l) => ['name' => (string) ($l['name'] ?? ''), 'color' => preg_match('/^[0-9a-f]{6}$/i', $l['color'] ?? '') ? $l['color'] : '888888'])->all(),
            'comments' => (int) ($i['comments'] ?? 0),
            'created_at' => $i['created_at'],
            'closed_at' => $i['closed_at'] ?? null,
            'author' => (string) ($i['user']['login'] ?? ''),
        ])->values()->all();
        $out = ['issues' => $issues, 'fetched_at' => now()->toIso8601String()];
        Cache::put($key, $out, self::TTL);

        return $out;
    }

    /** Nombre de bugs ouverts pour le badge du menu (null si GitHub ne répond pas). */
    public function openCount(): ?int
    {
        $r = $this->issues('open');

        return isset($r['error']) ? null : count($r['issues']);
    }

    public function forgetIssues(): void
    {
        Cache::forget('github.issues.open');
        Cache::forget('github.issues.closed');
    }
}
