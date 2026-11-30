<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\GitHub;
use Illuminate\Http\Request;

/** Bugs signalés sur GitHub (issues du dépôt public de PressGo). */
class BugsController extends Controller
{
    public function index(Request $request, GitHub $github)
    {
        $state = $request->query('etat') === 'fermes' ? 'closed' : 'open';
        $list = $github->issues($state);

        return view('admin.bugs', [
            'state' => $state,
            'list' => $list,
            'openCount' => $github->openCount(),
            'repo' => $github->repo(),
        ]);
    }

    public function refresh(GitHub $github)
    {
        $github->forgetIssues();

        return back()->with('ok', 'Liste actualisée');
    }
}
