<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Message;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Messages reçus par la page « Nous écrire » (site et app Windows). */
class MessagesController extends Controller
{
    public function index(Request $request)
    {
        $status = array_key_exists((string) $request->query('statut'), Message::STATUSES) ? $request->query('statut') : null;
        $type = array_key_exists((string) $request->query('type'), Message::TYPES) ? $request->query('type') : null;

        $messages = Message::query()
            ->when($status, fn ($q) => $q->where('status', $status))
            ->when($type, fn ($q) => $q->where('type', $type))
            ->latest()->paginate(25)->withQueryString();

        $counts = Message::selectRaw('status, count(*) as n')->groupBy('status')->pluck('n', 'status');

        return view('admin.messages.index', compact('messages', 'status', 'type', 'counts'));
    }

    public function show(Message $message)
    {
        return view('admin.messages.show', ['message' => $message]);
    }

    public function update(Request $request, Message $message)
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(array_keys(Message::STATUSES))],
            'note' => ['sometimes', 'nullable', 'string', 'max:5000'],
        ], [], ['status' => 'état', 'note' => 'note']);
        $message->update($data);

        return back()->with('ok', $request->has('note') ? 'Note enregistrée' : 'Marqué « '.$message->statusLabel().' »');
    }

    public function destroy(Message $message)
    {
        $message->delete();

        return redirect()->route('admin.messages')->with('ok', 'Message supprimé');
    }
}
