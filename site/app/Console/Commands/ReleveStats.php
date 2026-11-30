<?php

namespace App\Console\Commands;

use App\Services\Stats;
use Illuminate\Console\Command;

/** Relève chaque jour le total de téléchargements GitHub de chaque version (pour les téléchargements par jour). */
class ReleveStats extends Command
{
    protected $signature = 'stats:releve';

    protected $description = 'Enregistre le total de téléchargements du jour de chaque version (GitHub)';

    public function handle(Stats $stats): int
    {
        $stats->forget();
        $n = $stats->snapshot();
        if ($n === null) {
            $this->error('GitHub ne répond pas : relevé non enregistré.');

            return self::FAILURE;
        }
        $this->info("Relevé enregistré pour $n version(s).");

        return self::SUCCESS;
    }
}
