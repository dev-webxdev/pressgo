<?php

use App\Http\Middleware\PageCache;
use App\Support\SiteContent;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

// Le titre de l'accueil et la FAQ avaient été recopiés en base à l'installation de l'admin, avec les textes
// d'avant la refonte « Flux ». Ils n'ont jamais été modifiés dans l'admin : on les remplace par les textes
// actuels (noms des choix, « Où est mon fichier ? », recto/verso). Le bandeau d'annonce n'est pas touché.
return new class extends Migration
{
    public function up(): void
    {
        $d = SiteContent::defaults();
        foreach (['hero', 'faq'] as $key) {
            DB::table('settings')->updateOrInsert(
                ['key' => $key],
                ['value' => json_encode($d[$key], JSON_UNESCAPED_UNICODE), 'updated_at' => now(), 'created_at' => now()],
            );
        }
        // les pages publiques en cache sont reconstruites avec le nouveau texte
        try {
            PageCache::flush();
        } catch (\Throwable) {
            // cache indisponible pendant la migration : la page se reconstruira au changement de fichiers
        }
    }

    public function down(): void
    {
        // rien à défaire : l'ancien texte n'est plus utilisé
    }
};
