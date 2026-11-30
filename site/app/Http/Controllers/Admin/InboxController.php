<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Message;
use App\Services\GitHub;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;

/**
 * Boîte de réception : les messages de « Nous écrire » (site et app Windows) et les bugs signalés
 * sur GitHub, dans une seule liste, du plus récent au plus ancien.
 */
class InboxController extends Controller
{
    public const FILTERS = ['tout' => 'Tout', 'non-lus' => 'Non lus', 'site' => 'Messages du site', 'github' => 'Bugs GitHub'];

    private const PER_PAGE = 25;

    public function index(Request $request, GitHub $github)
    {
        $filter = array_key_exists((string) $request->query('filtre'), self::FILTERS) ? $request->query('filtre') : 'tout';
        // filtres fins des messages (état, type), proposés avec « Messages du site »
        $status = $filter === 'site' && array_key_exists((string) $request->query('statut'), Message::STATUSES) ? $request->query('statut') : null;
        $type = $filter === 'site' && array_key_exists((string) $request->query('type'), Message::TYPES) ? $request->query('type') : null;

        // bugs GitHub : ouverts (« non lus » tant qu'ils ne sont pas fermés), et fermés récemment
        $open = $filter === 'site' ? ['issues' => []] : $github->issues('open');
        $closed = in_array($filter, ['tout', 'github'], true) ? $github->issues('closed') : ['issues' => []];
        $ghError = $open['error'] ?? $closed['error'] ?? null;
        $tz = config('app.timezone');
        $issue = fn (array $i, bool $isOpen) => [
            'kind' => 'github',
            'open' => $isOpen,
            'date' => Carbon::parse($isOpen ? $i['created_at'] : ($i['closed_at'] ?? $i['created_at']))->setTimezone($tz),
        ] + $i;
        $ghItems = collect($open['issues'] ?? [])->map(fn ($i) => $issue($i, true))
            ->concat(collect($closed['issues'] ?? [])->map(fn ($i) => $issue($i, false)));

        // messages : les N plus récents suffisent pour remplir la page demandée une fois mélangés aux bugs
        $query = Message::query()
            ->when($filter === 'non-lus', fn ($q) => $q->where('status', 'nouveau'))
            ->when($status, fn ($q) => $q->where('status', $status))
            ->when($type, fn ($q) => $q->where('type', $type));
        $page = max(1, (int) $request->query('page', 1));
        $msgTotal = $filter === 'github' ? 0 : (clone $query)->count();
        $msgs = $filter === 'github' ? collect() : $query->latest()->latest('id')->take($page * self::PER_PAGE)->get()
            ->map(fn (Message $m) => ['kind' => 'message', 'date' => $m->created_at, 'm' => $m]);

        $all = $msgs->concat($ghItems)->sortByDesc(fn ($x) => $x['date']->getTimestamp())->values();
        $items = new LengthAwarePaginator(
            $all->slice(($page - 1) * self::PER_PAGE, self::PER_PAGE)->values(),
            $msgTotal + $ghItems->count(), self::PER_PAGE, $page,
            ['path' => $request->url(), 'query' => $request->query()],
        );

        $openCount = $github->openCount();

        return view('admin.inbox', [
            'filter' => $filter,
            'status' => $status,
            'type' => $type,
            'items' => $items,
            'unread' => Message::newCount() + ($openCount ?? 0),
            'msgCount' => Message::count(),
            'openCount' => $openCount,
            'statusCounts' => Message::selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status'),
            'ghError' => $ghError,
            'repo' => $github->repo(),
        ]);
    }

    public function refresh(GitHub $github)
    {
        $github->forgetIssues();

        return back()->with('ok', 'Bugs GitHub actualisés');
    }

    /** Ancienne page Messages : « ?statut=nouveau » devient « Non lus », le reste « Messages du site ». */
    public function oldMessages(Request $request)
    {
        $status = $request->query('statut');
        $type = $request->query('type');
        $query = $status === 'nouveau' && ! $type
            ? ['filtre' => 'non-lus']
            : array_filter(['filtre' => 'site', 'statut' => $status, 'type' => $type]);

        return redirect()->route('admin.inbox', $query, 301);
    }

    /** Ancienne page Bugs. */
    public function oldBugs()
    {
        return redirect()->route('admin.inbox', ['filtre' => 'github'], 301);
    }
}
