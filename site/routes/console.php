<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// relevé des téléchargements GitHub chaque jour, juste avant minuit (sert aux téléchargements par jour)
// sur le serveur : une tâche cron « php artisan schedule:run » chaque minute
Schedule::command('stats:releve')->daily()->at('23:55');
