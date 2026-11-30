<?php

namespace App\Http\Controllers;

use App\Models\Message;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\Response;

/**
 * Formulaire « Nous écrire » (contact.html) : chaque message est gardé pour l'espace admin (Messages).
 * L'app Windows envoie aussi ses messages ici (depuis son adresse interne tauri.localhost).
 */
class FeedbackController extends Controller
{
    /** Adresses de l'app Windows (Tauri) autorisées à envoyer un message au site. */
    private const APP_ORIGINS = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost'];

    public function store(Request $request)
    {
        // champ piège invisible rempli, ou envoi en moins de 2 secondes : c'est un robot.
        // On répond « envoyé » pour ne pas l'aider, mais rien n'est gardé.
        $elapsed = $request->input('elapsed');
        if (filled($request->input('website')) || (is_numeric($elapsed) && (float) $elapsed < 2)) {
            return $this->json($request, ['ok' => true]);
        }

        $v = Validator::make($request->all(), [
            'type' => ['nullable', 'string', 'max:20'],
            'title' => ['nullable', 'string', 'max:120'],
            'message' => ['nullable', 'string', 'max:5000'],
            'email' => ['nullable', 'email', 'max:150'],
            'version' => ['nullable', 'string', 'max:30'],
        ]);
        if ($v->errors()->has('email')) {
            return $this->json($request, ['ok' => false, 'error' => 'email'], 422);
        }
        if ($v->fails()) {
            return $this->json($request, ['ok' => false, 'error' => 'fail'], 422);
        }
        $title = trim((string) $request->input('title'));
        $body = trim((string) $request->input('message'));
        if ($title === '' && $body === '') {
            return $this->json($request, ['ok' => false, 'error' => 'empty'], 422);
        }
        // sujets de la page : bug, idea, question, other
        $type = strtolower((string) $request->input('type'));
        $type = match (true) {
            str_starts_with($type, 'bug') => 'bug',
            str_starts_with($type, 'id') => 'idee',
            str_starts_with($type, 'question') => 'question',
            default => 'autre',
        };

        // plafond du jour, tous visiteurs confondus : une vague de robots ne remplit pas la base
        $key = 'contact.jour.'.now()->toDateString();
        if ((int) Cache::get($key, 0) >= (int) config('site.feedback_daily_cap', 200)) {
            return $this->json($request, ['ok' => false, 'error' => 'rate'], 429);
        }
        Cache::add($key, 0, now()->endOfDay());
        Cache::increment($key);

        Message::create([
            'type' => $type,
            'title' => $title ?: null,
            'body' => $body ?: null,
            'email' => trim((string) $request->input('email')) ?: null,
            // seulement envoyé par l'app Windows : vide = message venu du site
            'app_version' => $request->input('version') ?: null,
            'lang' => 'fr',
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 400) ?: null,
            'status' => 'nouveau',
        ]);

        return $this->json($request, ['ok' => true]);
    }

    /** Question préalable du navigateur (CORS) avant un envoi depuis l'app Windows. */
    public function preflight(Request $request): Response
    {
        $r = response('', 204);
        if ($this->fromApp($request)) {
            $r->headers->set('Access-Control-Allow-Methods', 'POST');
            $r->headers->set('Access-Control-Allow-Headers', 'Content-Type, Accept');
            $r->headers->set('Access-Control-Max-Age', '86400');
        }

        return $this->cors($request, $r);
    }

    private function json(Request $request, array $data, int $status = 200): JsonResponse
    {
        return $this->cors($request, response()->json($data, $status));
    }

    private function fromApp(Request $request): bool
    {
        return in_array($request->headers->get('Origin'), self::APP_ORIGINS, true);
    }

    /** Seule l'app Windows peut lire la réponse depuis une autre adresse (aucun autre site). */
    private function cors(Request $request, $response)
    {
        if ($this->fromApp($request)) {
            $response->headers->set('Access-Control-Allow-Origin', $request->headers->get('Origin'));
        }
        $response->headers->set('Vary', 'Origin');

        return $response;
    }
}
