<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Stats;
use Illuminate\Http\Request;

/**
 * Vue d'ensemble : les chiffres clés (visiteurs, appli, images, téléchargements), un graphique par jour
 * et toutes les répartitions de l'ancienne page Statistiques.
 */
class DashboardController extends Controller
{
    public function index(Request $request, Stats $stats)
    {
        $days = Stats::period($request);

        // relevé du jour des téléchargements (mis à jour à chaque visite, la tâche du soir fait le reste)
        $stats->snapshot();

        $usage = $stats->usage($days);
        $ok = ! isset($usage['error']);
        // « 7 / 30 derniers jours » de l'appli ont besoin d'au moins 30 jours de données
        $usage30 = $days >= 30 || ! $ok ? $usage : $stats->usage(30);
        $before = $ok ? $stats->previousUsage($days) : null;

        // téléchargements par jour, sur deux périodes : la première moitié sert de comparaison
        $daily = $stats->dailyDownloads($days);
        $daily2 = $stats->dailyDownloads(2 * $days);

        // évolution en % par rapport à la période d'avant, seulement si les deux périodes sont comptées en entier
        $pct = fn ($now, $prev) => $prev ? (int) round(($now - $prev) / $prev * 100) : null;
        $change = [
            'visits' => $ok ? $pct($usage['visits'], $before['visits'] ?? null) : null,
            'app' => $ok ? $pct($usage['launches'], $before['launches'] ?? null) : null,
            'images' => $ok ? $pct($usage['images'], $before['images'] ?? null) : null,
            'downloads' => $daily2['complete']
                ? $pct($daily['total'], array_sum(array_filter(array_slice($daily2['days'], 0, $days), fn ($v) => $v !== null)))
                : null,
        ];

        return view('admin.dashboard', [
            'days' => $days,
            'usage' => $usage,
            'usage30' => $usage30,
            'change' => $change,
            'gh' => $stats->downloadsSinceZero(),
            'daily' => $daily,
            'usageZero' => $stats->usageZero(),
            'visitsZero' => $stats->visitsZero(),
            'downloadsZero' => $stats->downloadsZero(),
        ]);
    }

    /** Ancienne page Statistiques : tout est maintenant dans la Vue d'ensemble. */
    public function oldStats(Request $request)
    {
        return redirect()->route('admin.dashboard', ['jours' => Stats::period($request)], 301);
    }

    /** « Actualiser » : on oublie le cache pour relire GoatCounter et GitHub. */
    public function refresh(Request $request, Stats $stats)
    {
        $stats->forget();

        return back()->with('ok', 'Chiffres actualisés');
    }

    /** « Remettre à zéro » : les chiffres actuels deviennent le point de départ (rien n'est touché sur GitHub). */
    public function zero(Request $request, Stats $stats)
    {
        $undo = $request->boolean('annuler');
        $undo ? $stats->clearZero() : $stats->setZero();

        return back()->with('ok', $undo ? 'Remise à zéro annulée : tout est recompté depuis la première version' : 'Remis à zéro : les téléchargements comptent à partir de maintenant');
    }

    /** « Remettre à zéro » du compteur (images, app, pays ; pas les visites du site) : seuls les signaux reçus à partir de maintenant comptent (GoatCounter n'est pas modifié). */
    public function zeroUsage(Request $request, Stats $stats)
    {
        $undo = $request->boolean('annuler');
        $undo ? $stats->clearUsageZero() : $stats->setUsageZero();

        return back()->with('ok', $undo ? 'Remise à zéro annulée : tout est recompté depuis le début' : 'Remis à zéro : tout repart de 0 à partir de maintenant');
    }

    /** « Remettre à zéro » des visiteurs du site, à part du reste (GoatCounter n'est pas modifié). */
    public function zeroVisits(Request $request, Stats $stats)
    {
        $undo = $request->boolean('annuler');
        $undo ? $stats->clearVisitsZero() : $stats->setVisitsZero();

        return back()->with('ok', $undo ? 'Remise à zéro annulée : les visiteurs sont recomptés depuis le début' : 'Remis à zéro : les visiteurs du site repartent de 0 à partir de maintenant');
    }
}
