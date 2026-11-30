<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Message;
use App\Services\GitHub;
use App\Services\Stats;
use Illuminate\Http\Request;

/** Tableau de bord : les chiffres clés, avec des liens vers le détail. */
class DashboardController extends Controller
{
    public function index(Request $request, Stats $stats, GitHub $github)
    {
        // le tableau de bord propose 7 jours, 30 jours ou 1 an (pas 90 jours, réservé aux statistiques)
        $days = Stats::period($request, [7, 30, 365]);

        return view('admin.dashboard', [
            'days' => $days,
            'usage' => $stats->usage($days),
            'gh' => $stats->downloadsSinceZero(),
            'newMessages' => Message::newCount(),
            'openBugs' => $github->openCount(),
        ]);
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
