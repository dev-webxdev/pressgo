<?php

use App\Http\Controllers\Admin\AuthController;
use App\Http\Controllers\Admin\ContentController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\InboxController;
use App\Http\Controllers\Admin\MessagesController;
use App\Http\Controllers\FeedbackController;
use App\Http\Controllers\PageController;
use App\Http\Middleware\PageCache;
use Illuminate\Cookie\Middleware\AddQueuedCookiesToResponse;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\Route;
use Illuminate\View\Middleware\ShareErrorsFromSession;

// ───────────── Site public ─────────────
// sans session ni cookie : rien n'est créé en base pour un simple visiteur (ou un robot)
$stateless = [StartSession::class, ShareErrorsFromSession::class, AddQueuedCookiesToResponse::class, EncryptCookies::class, PreventRequestForgery::class];

// pages gardées en cache : servies en quelques millisecondes.
// Les adresses du site statique restent valables (/index.html, /contact.html) : l'app Windows
// et le service hors ligne (sw.js) utilisent ces noms de fichiers.
Route::middleware(PageCache::class)
    ->withoutMiddleware($stateless)
    ->group(function () {
        Route::get('/', [PageController::class, 'show'])->defaults('page', 'index')->name('accueil');
        Route::get('/index.html', [PageController::class, 'show'])->defaults('page', 'index');
        Route::get('/contact.html', [PageController::class, 'show'])->defaults('page', 'contact')->name('contact');
        // version anglaise : mêmes pages, dans le dossier en/ (resources/pages/en/)
        Route::get('/en', [PageController::class, 'show'])->defaults('page', 'en')->name('en.accueil');
        Route::get('/en/index.html', [PageController::class, 'show'])->defaults('page', 'en');
        Route::get('/en/contact.html', [PageController::class, 'show'])->defaults('page', 'en.contact')->name('en.contact');
    });

// formulaire « Nous écrire » : 5 messages par tranche de 10 minutes au plus (plafond du jour dans le contrôleur)
Route::post('/contact', [FeedbackController::class, 'store'])->middleware('throttle:5,10')->withoutMiddleware($stateless)->name('contact.send');
// l'app Windows envoie aussi ses messages ici : réponse à la question préalable du navigateur
Route::options('/contact', [FeedbackController::class, 'preflight'])->withoutMiddleware($stateless);

// l'ancienne page Statistiques publique est remplacée par l'espace admin
Route::redirect('/statistiques.html', '/admin/statistiques', 301)->withoutMiddleware($stateless);

// ───────────── Espace admin ─────────────
Route::prefix('admin')->name('admin.')->group(function () {
    Route::middleware('guest')->group(function () {
        Route::get('/connexion', [AuthController::class, 'show'])->name('login');
        // limite « login » (AppServiceProvider) : un mot de passe ne se devine pas en boucle
        Route::post('/connexion', [AuthController::class, 'login'])->middleware('throttle:login')->name('login.post');
    });
    Route::middleware('auth')->group(function () {
        // 3 pages : Vue d'ensemble, Boîte de réception, Contenu du site
        Route::get('/', [DashboardController::class, 'index'])->name('dashboard');
        Route::post('/actualiser', [DashboardController::class, 'refresh'])->name('refresh');
        Route::post('/zero', [DashboardController::class, 'zero'])->name('zero');
        Route::post('/zero-utilisateurs', [DashboardController::class, 'zeroUsage'])->name('zero.usage');
        Route::post('/zero-visiteurs', [DashboardController::class, 'zeroVisits'])->name('zero.visits');

        Route::get('/boite', [InboxController::class, 'index'])->name('inbox');
        Route::post('/boite/actualiser', [InboxController::class, 'refresh'])->name('inbox.refresh');

        // détail d'un message (ouvert depuis la boîte de réception)
        Route::get('/messages/{message}', [MessagesController::class, 'show'])->name('messages.show');
        Route::patch('/messages/{message}', [MessagesController::class, 'update'])->name('messages.update');
        Route::delete('/messages/{message}', [MessagesController::class, 'destroy'])->name('messages.destroy');

        Route::get('/contenu', [ContentController::class, 'edit'])->name('content');
        Route::put('/contenu', [ContentController::class, 'update'])->name('content.update');

        // anciennes adresses : Statistiques est dans la Vue d'ensemble, Messages et Bugs dans la Boîte de réception
        Route::get('/statistiques', [DashboardController::class, 'oldStats'])->name('stats');
        Route::get('/messages', [InboxController::class, 'oldMessages'])->name('messages');
        Route::get('/bugs', [InboxController::class, 'oldBugs'])->name('bugs');

        Route::post('/deconnexion', [AuthController::class, 'logout'])->name('logout');
    });
});

// « login » attendu par Laravel quand une page admin est ouverte sans être connecté
Route::redirect('/login', '/admin/connexion')->name('login')->withoutMiddleware($stateless);

// comme l'ancien serveur nginx : une adresse inconnue ramène au convertisseur
// (les fichiers .js, .css… manquants restent de vraies erreurs 404, réglées dans nginx)
Route::fallback(fn () => redirect('/'))->withoutMiddleware($stateless);
