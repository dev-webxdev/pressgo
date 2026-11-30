<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Message;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Un message reçu par la page « Nous écrire » (site et app Windows). La liste est dans la Boîte de réception. */
class MessagesController extends Controller
{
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

        return redirect()->route('admin.inbox')->with('ok', 'Message supprimé');
    }
}
