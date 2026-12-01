<?php

namespace App\Services;

use App\Models\DownloadSnapshot;
use App\Models\Setting;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Chiffres de l'espace admin : compteur anonyme du site et de l'app (GoatCounter) et téléchargements (GitHub).
 * La clé GoatCounter reste sur le serveur (.env) ; les réponses sont gardées 10 minutes en cache.
 *
 * Chemins envoyés par public/stats.js (jamais une photo, un nom ou une adresse) :
 *   /site                              visite du site (une fois par jour au plus)
 *   /installation/<version>            première ouverture de l'app Windows
 *   /app/<version>                     lancement de l'app (une fois par jour au plus)
 *   /images/<choix>/<site|app>/<n>     n images converties et téléchargées pour ce choix
 *   /telechargement/<méthode>/<site|app>  façon de les recevoir (zip, each, pdf, une)
 */
class Stats
{
    private const TTL = 600;

    public const PERIODS = [7, 30, 90, 365];

    /** Les choix de l'accueil (mêmes libellés que INTENT_LABELS dans public/common.js). */
    public const INTENTS = ['iphone' => 'Photos iPhone → JPG', 'mail' => 'Photo trop lourde', 'pdfsmall' => 'PDF trop lourd', 'pdf' => 'Fusionner en un PDF', 'other' => 'Changer le format', 'recto' => 'Recto/verso sur une page'];

    /** Façons de recevoir les images. */
    public const METHODS = ['zip' => 'Tout dans un seul fichier', 'each' => 'Chaque image à part', 'pdf' => 'PDF', 'une' => 'Une image depuis la liste', 'partage' => 'Partagé depuis le téléphone'];

    /** Une erreur (GoatCounter ou GitHub injoignable) est gardée 90 secondes : on ne relance pas l'appel à chaque page. */
    private const ERROR_TTL = 90;

    /** Au plus 1000 images par signal : un faux compteur ne fausse pas tout. */
    private const MAX_IMAGES = 1000;

    public function __construct(private GitHub $github) {}

    /** Période demandée (« ?jours= ») parmi celles proposées par la page, 30 jours sinon. */
    public static function period(Request $request, array $allowed = self::PERIODS): int
    {
        $days = (int) $request->query('jours');

        return in_array($days, $allowed, true) ? $days : 30;
    }

    public function forget(): void
    {
        foreach (self::PERIODS as $d) {
            Cache::forget("stats.gc.$d");
            Cache::forget("stats.gc.$d.avant");
        }
        Cache::forget('stats.gh');
    }

    /** Découpe un chemin envoyé par stats.js, ou null (« /test » et autres). */
    public static function parsePath(string $path): ?array
    {
        // GoatCounter enregistre les « évènements » (images, téléchargements) sans le « / » du début
        $path = '/'.ltrim($path, '/');
        if (preg_match('#^/site/?$#', $path)) {
            return ['kind' => 'site'];
        }
        if (preg_match('#^/(app|installation)/([0-9A-Za-z._+?-]+)/?$#', $path, $m)) {
            return ['kind' => $m[1], 'version' => $m[2]];
        }
        if (preg_match('#^/images/([a-z0-9_-]+)/(site|app)/(\d+)/?$#', $path, $m)) {
            return ['kind' => 'images', 'intent' => $m[1], 'where' => $m[2], 'n' => min(self::MAX_IMAGES, (int) $m[3])];
        }
        if (preg_match('#^/telechargement/([a-z0-9_-]+)/(site|app)/?$#', $path, $m)) {
            return ['kind' => 'telechargement', 'method' => $m[1], 'where' => $m[2]];
        }

        return null;
    }

    // ───── « Remettre à zéro » du compteur : GoatCounter ne peut pas être vidé, on mémorise un point de départ ─────

    /** Moment à partir duquel les signaux comptent, hors visites du site (null : depuis le début). */
    public function usageZero(): ?Carbon
    {
        return $this->zeroAt('usage_zero');
    }

    /** Par défaut le compte repart de maintenant. GoatCounter compte heure par heure : l'heure en cours reste comptée, pour voir tout de suite un essai fait juste après. */
    public function setUsageZero(?Carbon $at = null): void
    {
        $this->setZeroAt('usage_zero', $at);
    }

    public function clearUsageZero(): void
    {
        $this->clearZeroAt('usage_zero');
    }

    /** Moment à partir duquel les visites du site comptent (null : depuis le début). Indépendant du reste. */
    public function visitsZero(): ?Carbon
    {
        return $this->zeroAt('visits_zero');
    }

    public function setVisitsZero(?Carbon $at = null): void
    {
        $this->setZeroAt('visits_zero', $at);
    }

    public function clearVisitsZero(): void
    {
        $this->clearZeroAt('visits_zero');
    }

    private function zeroAt(string $key): ?Carbon
    {
        try {
            $v = Setting::where('key', $key)->value('value');
        } catch (\Throwable) {
            return null;
        }
        $v = $v ? json_decode($v, true) : null;

        return $v ? Carbon::parse($v)->setTimezone(config('app.timezone')) : null;
    }

    private function setZeroAt(string $key, ?Carbon $at): void
    {
        $at = ($at ?? Carbon::now())->copy()->setTimezone(config('app.timezone'));
        Setting::updateOrCreate(['key' => $key], ['value' => json_encode($at->toIso8601String())]);
        $this->forget();
    }

    private function clearZeroAt(string $key): void
    {
        Setting::where('key', $key)->delete();
        $this->forget();
    }

    /** Utilisation (site et app) sur les `$days` derniers jours, ou ['error' => …]. */
    public function usage(int $days): array
    {
        // une erreur (clé manquante, GoatCounter injoignable) n'est gardée que peu de temps : on réessaie vite
        if ($hit = Cache::get("stats.gc.$days")) {
            return $hit;
        }
        $r = $this->fetchUsage($days);
        Cache::put("stats.gc.$days", $r, isset($r['error']) ? self::ERROR_TTL : self::TTL);

        return $r;
    }

    /**
     * Mêmes chiffres sur la période d'avant (les `$days` jours qui précèdent), pour l'évolution en %.
     * Une valeur est null quand on ne peut pas comparer honnêtement : remise à zéro tombée dans cette période,
     * ou GoatCounter injoignable. Renvoie null si rien n'est comparable.
     */
    public function previousUsage(int $days): ?array
    {
        $start = Carbon::today()->subDays(2 * $days - 1);
        $visitsOk = ! ($z = $this->visitsZero()) || $z->lte($start);
        $usageOk = ! ($z = $this->usageZero()) || $z->lte($start);
        if (! $visitsOk && ! $usageOk) {
            return null;
        }
        $r = Cache::get("stats.gc.$days.avant");
        if (! $r) {
            $r = $this->fetchUsage($days, true);
            Cache::put("stats.gc.$days.avant", $r, isset($r['error']) ? self::ERROR_TTL : self::TTL);
        }
        if (isset($r['error'])) {
            return null;
        }

        return [
            'visits' => $visitsOk ? $r['visits'] : null,
            'launches' => $usageOk ? $r['launches'] : null,
            'images' => $usageOk ? $r['images'] : null,
        ];
    }

    /** $before : la période qui précède (sans remise à zéro ni pays, voir previousUsage). */
    private function fetchUsage(int $days, bool $before = false): array
    {
        $code = config('services.goatcounter.code');
        $token = config('services.goatcounter.token');
        if (! $token) {
            return ['error' => 'Clé GoatCounter manquante : ajoute GOATCOUNTER_TOKEN dans le fichier .env (ou les variables de Coolify).'];
        }
        $end = $before ? Carbon::today()->subDays($days) : Carbon::today();
        $start = $end->copy()->subDays($days - 1);
        // deux remises à zéro indépendantes : les visites du site d'un côté, tout le reste de l'autre
        // (pour la période d'avant, previousUsage écarte déjà les chiffres touchés par une remise à zéro)
        $zero = $before ? null : $this->usageZero();
        $visitsZero = $before ? null : $this->visitsZero();
        $from = fn (?Carbon $z) => $z && $z->copy()->startOfDay()->gt($start) ? $z->copy()->startOfDay() : $start;
        $locStart = $from($zero);
        $fetchStart = $from($visitsZero)->lt($locStart) ? $from($visitsZero) : $locStart;

        $http = Http::withToken($token)->acceptJson()->connectTimeout(3)->timeout(6)->baseUrl("https://$code.goatcounter.com/api/v0");
        // pour GoatCounter, « end » est exclu : on demande jusqu'à demain pour avoir aujourd'hui
        $range = ['start' => $fetchStart->toDateString(), 'end' => $end->copy()->addDay()->toDateString()];
        $locRange = ['start' => $locStart->toDateString()] + $range;
        $hitsList = [];
        $locs = null;
        try {
            // GoatCounter renvoie 100 chemins au plus : on demande la suite en excluant ceux déjà reçus
            $seen = [];
            for ($page = 0; $page < 10; $page++) {
                $hits = $http->get('/stats/hits', $range + ['limit' => 100] + ($seen ? ['exclude_paths' => implode(',', $seen)] : []));
                if ($hits->status() === 401 || $hits->status() === 403) {
                    return ['error' => 'Clé GoatCounter refusée : vérifie GOATCOUNTER_TOKEN et la permission « Read statistics ».'];
                }
                if (! $hits->ok()) {
                    return ['error' => 'GoatCounter a répondu '.$hits->status().'.'];
                }
                $batch = $hits->json('hits') ?? [];
                $hitsList = array_merge($hitsList, $batch);
                foreach ($batch as $h) {
                    if (isset($h['path_id'])) {
                        $seen[] = $h['path_id'];
                    }
                }
                if (! $hits->json('more') || ! $batch) {
                    break;
                }
            }
            $locs = $before ? null : $http->get('/stats/locations', $locRange + ['limit' => 30]);
        } catch (\Throwable $e) {
            return ['error' => 'GoatCounter ne répond pas : '.$e->getMessage()];
        }

        // un jour par case, du plus ancien au plus récent
        $empty = [];
        for ($d = $start->copy(); $d->lte($end); $d->addDay()) {
            $empty[$d->toDateString()] = 0;
        }
        $active = $installsPerDay = $visitsPerDay = $imagesPerDay = $empty;
        $versions = $intents = $methods = [];
        $installs = $launches = $visits = $images = $imagesSite = $imagesApp = 0;
        foreach ($hitsList as $h) {
            $p = self::parsePath($h['path'] ?? '');
            if (! $p) {
                continue;
            }
            // signaux par jour, après la remise à zéro : avant rien ne compte ; le jour même, seulement les heures pleines qui suivent
            $z = $p['kind'] === 'site' ? $visitsZero : $zero;
            $zeroDay = $z?->toDateString();
            $zeroHour = $z ? $z->hour : 0; // l'heure de la remise à zéro est comptée (un essai juste après apparaît tout de suite)
            $perDay = [];
            foreach ($h['stats'] ?? [] as $s) {
                $day = $s['day'] ?? '';
                if (! isset($empty[$day]) || ($zeroDay && $day < $zeroDay)) {
                    continue;
                }
                $n = $day === $zeroDay
                    ? array_sum(array_slice($s['hourly'] ?? [], $zeroHour))
                    : (isset($s['daily']) ? (int) $s['daily'] : array_sum($s['hourly'] ?? []));
                if ($n) {
                    $perDay[$day] = ($perDay[$day] ?? 0) + $n;
                }
            }
            $total = array_sum($perDay);
            if (! $total) {
                continue;
            }
            switch ($p['kind']) {
                case 'site':
                    $visits += $total;
                    foreach ($perDay as $day => $n) {
                        $visitsPerDay[$day] += $n;
                    }
                    break;
                case 'app':
                case 'installation':
                    // une première ouverture compte aussi comme une personne active ce jour-là
                    $launches += $total;
                    foreach ($perDay as $day => $n) {
                        $active[$day] += $n;
                        if ($p['kind'] === 'installation') {
                            $installsPerDay[$day] += $n;
                        }
                    }
                    if ($p['kind'] === 'installation') {
                        $installs += $total;
                    }
                    $versions[$p['version']] = ($versions[$p['version']] ?? 0) + $total;
                    break;
                case 'images':
                    $n = $total * $p['n'];
                    $images += $n;
                    if ($p['where'] === 'app') {
                        $imagesApp += $n;
                    } else {
                        $imagesSite += $n;
                    }
                    $label = self::INTENTS[$p['intent']] ?? $p['intent'];
                    $intents[$label] = ($intents[$label] ?? 0) + $n;
                    foreach ($perDay as $day => $c) {
                        $imagesPerDay[$day] += $c * $p['n'];
                    }
                    break;
                case 'telechargement':
                    $label = self::METHODS[$p['method']] ?? $p['method'];
                    $methods[$label] = ($methods[$label] ?? 0) + $total;
                    break;
            }
        }
        uksort($versions, fn ($a, $b) => version_compare($b, $a));
        arsort($intents);
        arsort($methods);
        $countries = collect($locs && $locs->ok() ? ($locs->json('stats') ?? []) : [])
            ->map(fn ($l) => ['name' => $l['name'] ?? ($l['id'] ?? '?'), 'count' => (int) ($l['count'] ?? 0)])
            ->filter(fn ($l) => $l['count'] > 0 && $l['name'] !== '')->values()->all();
        $vals = array_values($active);
        $max = $vals ? max($vals) : 0;
        $today = $end->toDateString();
        $nDays = count($empty) ?: 1;

        return [
            // app Windows : personnes qui l'ont ouverte, par jour
            'days' => $active,
            'installs_days' => $installsPerDay,
            'today' => $active[$today] ?? 0,
            'sum' => array_sum($vals),
            'average' => round(array_sum($vals) / $nDays, 1),
            'max' => $max,
            'max_day' => $max ? array_search($max, $active, true) : null,
            'installs' => $installs,
            'launches' => $launches,
            'versions' => $versions,
            // site : visites (une par personne et par jour)
            'visits_days' => $visitsPerDay,
            'visits' => $visits,
            'visits_today' => $visitsPerDay[$today] ?? 0,
            'visits_average' => round($visits / $nDays, 1),
            // images converties et téléchargées (site et app)
            'images_days' => $imagesPerDay,
            'images' => $images,
            'images_site' => $imagesSite,
            'images_app' => $imagesApp,
            'images_today' => $imagesPerDay[$today] ?? 0,
            'intents' => $intents,
            'methods' => $methods,
            'countries' => $countries,
            'zero_at' => $zero?->toIso8601String(),
            'visits_zero_at' => $visitsZero?->toIso8601String(),
        ];
    }

    /** Somme des personnes par jour sur les `$n` derniers jours (une personne fidèle compte une fois par jour). */
    public static function lastDays(array $perDay, int $n): int
    {
        return array_sum(array_slice($perDay, -$n));
    }

    // ───── « Remettre à zéro » des téléchargements : point de départ mémorisé ici, GitHub n'est jamais modifié ─────

    /** Les chiffres actuels de chaque version deviennent le zéro. */
    public function setZero(): void
    {
        Cache::forget('stats.gh');
        $d = $this->downloads();
        if (isset($d['error'])) {
            return;
        }
        $tags = [];
        foreach ($d['releases'] as $r) {
            $tags[$r['tag']] = ['downloads' => $r['downloads'], 'updates' => $r['updates']];
        }
        Setting::updateOrCreate(['key' => 'downloads_zero'], ['value' => json_encode(['at' => now()->toIso8601String(), 'tags' => $tags])]);
        Cache::forget('admin.zero');
    }

    public function clearZero(): void
    {
        Setting::where('key', 'downloads_zero')->delete();
        Cache::forget('admin.zero');
    }

    /**
     * Point de départ des téléchargements ['at' => …, 'tags' => …], ou null.
     * Gardé dans les réglages (un vidage du cache ne le perd plus) ; l'ancien emplacement
     * dans le cache est relu une fois puis recopié dans les réglages.
     */
    private function zeroBaseline(): ?array
    {
        try {
            $v = Setting::where('key', 'downloads_zero')->value('value');
            if ($v !== null) {
                return json_decode($v, true) ?: null;
            }
            $old = Cache::get('admin.zero');
            if (is_array($old) && isset($old['at'])) {
                Setting::updateOrCreate(['key' => 'downloads_zero'], ['value' => json_encode($old)]);
                Cache::forget('admin.zero');

                return $old;
            }
        } catch (\Throwable) {
        }

        return null;
    }

    /** Date de la remise à zéro des téléchargements (null : depuis la première version). */
    public function downloadsZero(): ?Carbon
    {
        $z = $this->zeroBaseline();

        return isset($z['at']) ? Carbon::parse($z['at'])->setTimezone(config('app.timezone')) : null;
    }

    /** Téléchargements depuis la dernière remise à zéro (une nouvelle version part de 0). */
    public function downloadsSinceZero(): array
    {
        $d = $this->downloads();
        if (isset($d['error'])) {
            return $d;
        }
        $zero = $this->zeroBaseline();
        $base = $zero['tags'] ?? [];
        $rel = collect($d['releases'])->map(function ($r) use ($base) {
            $r['downloads'] = max(0, $r['downloads'] - ($base[$r['tag']]['downloads'] ?? 0));
            $r['updates'] = max(0, $r['updates'] - ($base[$r['tag']]['updates'] ?? 0));

            return $r;
        });

        return [
            'releases' => $rel->all(),
            'downloads' => $rel->sum('downloads'),
            'updates' => $rel->sum('updates'),
            'latest' => $rel->first(),
            'zero_at' => $zero['at'] ?? null,
        ];
    }

    /** Téléchargements GitHub par version, ou ['error' => …]. */
    public function downloads(): array
    {
        if ($hit = Cache::get('stats.gh')) {
            return $hit;
        }
        $res = $this->github->get('/releases', ['per_page' => 100]);
        if (isset($res['error'])) {
            // gardée peu de temps : GitHub n'est pas relancé à chaque page tant qu'il ne répond pas
            $err = ['error' => $res['error']];
            Cache::put('stats.gh', $err, self::ERROR_TTL);

            return $err;
        }
        $rel = collect($res['data'] ?? [])->reject(fn ($x) => $x['draft'] ?? false)->map(function ($x) {
            $v = ['tag' => $x['tag_name'], 'date' => $x['published_at'] ?? $x['created_at'], 'downloads' => 0, 'updates' => 0];
            foreach ($x['assets'] ?? [] as $a) {
                $name = strtolower($a['name']);
                if (GitHub::isInstaller($name)) {
                    $v['downloads'] += $a['download_count'] ?? 0;
                } elseif ($name === 'pressgo.exe') {
                    $v['updates'] += $a['download_count'] ?? 0;
                }
            }

            return $v;
        })->sortByDesc('date')->values();

        $r = [
            'releases' => $rel->all(),
            'downloads' => $rel->sum('downloads'),
            'updates' => $rel->sum('updates'),
            'latest' => $rel->first(),
        ];
        Cache::put('stats.gh', $r, self::TTL);

        return $r;
    }

    // ───── Relevé quotidien des téléchargements (GitHub ne donne que des totaux) ─────

    /** Enregistre (ou met à jour) le total du jour de chaque version. Renvoie le nombre de versions relevées, ou null. */
    public function snapshot(): ?int
    {
        $d = $this->downloads();
        if (isset($d['error'])) {
            return null;
        }
        $today = Carbon::today()->toDateString();
        foreach ($d['releases'] as $r) {
            DownloadSnapshot::updateOrCreate(['date' => $today, 'version' => $r['tag']], ['count' => $r['downloads']]);
        }

        return count($d['releases']);
    }

    public function hasSnapshotToday(): bool
    {
        return DownloadSnapshot::where('date', Carbon::today()->toDateString())->exists();
    }

    /**
     * Téléchargements par jour, calculés par différence entre deux relevés.
     * Le jour du premier relevé (et avant) vaut null : on ne sait pas encore.
     * Respecte la remise à zéro des téléchargements.
     */
    public function dailyDownloads(int $days): array
    {
        $end = Carbon::today();
        $start = $end->copy()->subDays($days - 1);
        // seuls les relevés de la période sont lus, plus le dernier d'avant pour servir de point de comparaison
        $baseline = DownloadSnapshot::where('date', '<', $start->toDateString())->max('date');
        $firstEver = DownloadSnapshot::min('date');
        $byDate = [];
        $rows = DownloadSnapshot::where('date', '>=', $baseline ?? $start->toDateString())
            ->where('date', '<=', $end->toDateString())->orderBy('date')->get();
        foreach ($rows as $s) {
            $byDate[Carbon::parse($s->date)->toDateString()][$s->version] = $s->count;
        }
        $diff = [];
        $prev = null;
        foreach ($byDate as $date => $counts) {
            if ($prev !== null) {
                $n = 0;
                foreach ($counts as $v => $c) {
                    $n += max(0, $c - ($prev[$v] ?? 0));
                }
                $diff[$date] = $n;
            }
            $prev = $counts;
        }
        $first = $firstEver ? Carbon::parse($firstEver)->toDateString() : null;
        $zero = $this->downloadsZero()?->toDateString();
        $out = [];
        for ($d = $start->copy(); $d->lte($end); $d->addDay()) {
            $k = $d->toDateString();
            if ($first === null || $k <= $first || ($zero && $k < $zero)) {
                $out[$k] = null;
            } else {
                // un jour sans relevé vaut 0 : ses téléchargements sont comptés au relevé suivant
                $out[$k] = $diff[$k] ?? 0;
            }
        }
        $known = array_filter($out, fn ($v) => $v !== null);

        return [
            'days' => $out,
            'total' => array_sum($known),
            'first' => $first,
            // la période entière est-elle couverte par les relevés ?
            'complete' => $first !== null && $first < $start->toDateString() && (! $zero || $zero <= $start->toDateString()),
        ];
    }
}
