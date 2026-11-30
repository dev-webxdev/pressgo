<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    // espace admin : compteur anonyme du site et de l'app (pressgo.goatcounter.com)
    //   code  : sous-domaine du compteur ; token : clé « Read statistics », lue seulement par le serveur (jamais envoyée au navigateur)
    'goatcounter' => [
        'code' => env('GOATCOUNTER_CODE', 'pressgo'),
        'token' => env('GOATCOUNTER_TOKEN'),
    ],


    // espace admin : téléchargements de l'installateur et bugs signalés (dépôt public de l'app)
    'github' => [
        'releases' => env('GITHUB_RELEASES', 'dev-webxdev/pressgo'),
        // clé facultative : relève la limite de 60 demandes par heure (jamais envoyée au navigateur)
        'token' => env('GITHUB_TOKEN'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
