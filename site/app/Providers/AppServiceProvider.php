<?php

namespace App\Providers;

use App\Models\Message;
use App\Services\GitHub;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\View;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // en ligne, les adresses viennent toujours de APP_URL, jamais de l'adresse demandée
        if ($this->app->isProduction()) {
            $root = (string) config('app.url');
            URL::forceRootUrl($root);
            if (str_starts_with($root, 'https://')) {
                URL::forceScheme('https');
            }
        }

        // connexion admin : 5 essais par minute par adresse IP, et 20 par heure pour une même adresse e-mail
        RateLimiter::for('login', function (Request $request) {
            $email = mb_strtolower(trim((string) $request->input('email')));

            return [
                Limit::perMinute(5)->by('ip:'.$request->ip()),
                Limit::perHour(20)->by($email !== '' ? 'email:'.$email : 'ip-h:'.$request->ip()),
            ];
        });

        // espace admin : pastilles du menu (messages à lire, bugs ouverts)
        View::composer('admin.layout', function ($view) {
            if (! auth()->check()) {
                return;
            }
            $view->with([
                'navNewMessages' => Message::newCount(),
                'navOpenBugs' => app(GitHub::class)->openCount(),
            ]);
        });
    }
}
