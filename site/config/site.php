<?php

return [
    // pages publiques gardées en cache (reconstruites toutes seules à chaque changement) : PAGE_CACHE=false pour couper
    'page_cache' => env('PAGE_CACHE', true),

    // formulaire « Nous écrire » : nombre de messages gardés par jour au plus, tous visiteurs confondus
    'feedback_daily_cap' => (int) env('FEEDBACK_DAILY_CAP', 200),
];
