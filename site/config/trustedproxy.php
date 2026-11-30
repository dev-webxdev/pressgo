<?php

return [
    // relais de confiance : adresses ou plages séparées par des virgules, ou « * » ; vide = aucun
    'proxies' => env('TRUSTED_PROXIES') ?: null,
];
