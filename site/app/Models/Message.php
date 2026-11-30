<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Message envoyé depuis la page « Nous écrire » (site ou app Windows). */
class Message extends Model
{
    public const TYPES = ['bug' => 'Bug', 'idee' => 'Idée', 'question' => 'Question', 'autre' => 'Autre'];

    public const STATUSES = ['nouveau' => 'Nouveau', 'en_cours' => 'En cours', 'regle' => 'Réglé'];

    protected $fillable = ['type', 'title', 'body', 'email', 'app_version', 'lang', 'user_agent', 'status', 'note'];

    /** Nombre de messages pas encore lus (0 si la base ne répond pas). */
    public static function newCount(): int
    {
        try {
            return static::where('status', 'nouveau')->count();
        } catch (\Throwable) {
            return 0;
        }
    }

    public function typeLabel(): string
    {
        return self::TYPES[$this->type] ?? 'Autre';
    }

    /** D'où vient le message : l'app Windows envoie sa version, le site non. */
    public function source(): string
    {
        return $this->app_version ? 'App Windows '.$this->app_version : 'Site web';
    }

    public function statusLabel(): string
    {
        return self::STATUSES[$this->status] ?? $this->status;
    }

    /** Nom court du navigateur, lu dans l'en-tête envoyé par le visiteur. */
    public function browser(): ?string
    {
        $ua = (string) $this->user_agent;
        if ($ua === '') {
            return null;
        }
        $name = match (true) {
            str_contains($ua, 'Edg/') => 'Edge',
            str_contains($ua, 'OPR/') => 'Opera',
            str_contains($ua, 'Firefox/') => 'Firefox',
            str_contains($ua, 'Chrome/') => 'Chrome',
            str_contains($ua, 'Safari/') => 'Safari',
            default => 'Autre navigateur',
        };
        $os = match (true) {
            str_contains($ua, 'Windows') => 'Windows',
            str_contains($ua, 'Android') => 'Android',
            str_contains($ua, 'iPhone') || str_contains($ua, 'iPad') => 'iOS',
            str_contains($ua, 'Mac OS') => 'macOS',
            str_contains($ua, 'Linux') => 'Linux',
            default => null,
        };

        return $os ? "$name sur $os" : $name;
    }

    /** Lien « Répondre par e-mail » : ouvre la messagerie avec l'objet et le message cité. */
    public function mailto(): ?string
    {
        if (! $this->email) {
            return null;
        }
        $subject = 'PressGo : '.($this->title ?: ($this->type === 'bug' ? 'ton signalement' : 'ton message'));
        $quote = collect(preg_split('/\R/', (string) $this->body))->map(fn ($l) => '> '.$l)->implode("\n");
        $body = "Bonjour,\n\n\n\n---\nTon message du ".$this->created_at->locale('fr')->isoFormat('D MMMM YYYY')." :\n".$quote;

        return 'mailto:'.rawurlencode($this->email).'?subject='.rawurlencode($subject).'&body='.rawurlencode(mb_substr($body, 0, 1500));
    }
}
