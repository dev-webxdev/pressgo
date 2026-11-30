<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Stats;
use Illuminate\Http\Request;

/** Statistiques complètes : images converties, visites du site, app Windows, téléchargements, répartitions. */
class StatsController extends Controller
{
    public function index(Request $request, Stats $stats)
    {
        $days = Stats::period($request);

        // relevé du jour des téléchargements (mis à jour à chaque visite, la tâche du soir fait le reste)
        $stats->snapshot();

        $usage = $stats->usage($days);
        // « actifs sur 30 jours » a besoin d'au moins 30 jours de données
        $usage30 = $days >= 30 || isset($usage['error']) ? $usage : $stats->usage(30);

        return view('admin.stats', [
            'days' => $days,
            'usage' => $usage,
            'usage30' => $usage30,
            'gh' => $stats->downloadsSinceZero(),
            'daily' => $stats->dailyDownloads($days),
            'usageZero' => $stats->usageZero(),
            'downloadsZero' => $stats->downloadsZero(),
        ]);
    }
}
