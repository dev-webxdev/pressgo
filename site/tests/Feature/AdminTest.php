<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use App\Models\Message;
use App\Models\User;
use App\Services\Stats;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class AdminTest extends TestCase
{
    use RefreshDatabase;

    private function day(int $n): array
    {
        return ['day' => now()->toDateString(), 'daily' => $n, 'hourly' => array_fill(0, 24, 0)];
    }

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.goatcounter.token' => 'test']);
        Http::preventStrayRequests();
        Http::fake([
            // chemins envoyés par public/stats.js
            'pressgo.goatcounter.com/api/v0/stats/hits*' => Http::response(['more' => false, 'hits' => [
                ['path_id' => 1, 'path' => '/site', 'count' => 9, 'stats' => [$this->day(9)]],
                ['path_id' => 2, 'path' => '/app/1.1.0', 'count' => 3, 'stats' => [$this->day(3)]],
                ['path_id' => 3, 'path' => '/installation/1.1.0', 'count' => 2, 'stats' => [$this->day(2)]],
                ['path_id' => 4, 'path' => '/images/iphone/site/12', 'count' => 2, 'stats' => [$this->day(2)]],
                ['path_id' => 5, 'path' => '/images/pdfsmall/app/3', 'count' => 1, 'stats' => [$this->day(1)]],
                ['path_id' => 6, 'path' => '/images/mail/site/99999', 'count' => 1, 'stats' => [$this->day(1)]],
                ['path_id' => 7, 'path' => '/telechargement/zip/site', 'count' => 2, 'stats' => [$this->day(2)]],
                ['path_id' => 8, 'path' => '/telechargement/une/app', 'count' => 1, 'stats' => [$this->day(1)]],
                ['path_id' => 9, 'path' => '/test', 'count' => 50, 'stats' => [$this->day(50)]],
            ]]),
            'pressgo.goatcounter.com/api/v0/stats/locations*' => Http::response(['stats' => [['id' => 'FR', 'name' => 'France', 'count' => 14]]]),
            'api.github.com/repos/dev-webxdev/pressgo/releases*' => Http::response([
                ['tag_name' => 'v1.1.0', 'published_at' => now()->toIso8601String(), 'draft' => false, 'assets' => [['name' => 'PressGo_Setup.exe', 'download_count' => 12]]],
                ['tag_name' => 'v1.0.0', 'published_at' => now()->subMonth()->toIso8601String(), 'draft' => false, 'assets' => [['name' => 'PressGo_Setup.exe', 'download_count' => 5], ['name' => 'autre.zip', 'download_count' => 100]]],
            ]),
            'api.github.com/repos/dev-webxdev/pressgo/issues*' => Http::response([
                ['number' => 7, 'title' => 'La photo <b>bloque</b>', 'html_url' => 'https://github.com/dev-webxdev/pressgo/issues/7', 'labels' => [['name' => 'bug', 'color' => 'd73a4a']], 'comments' => 2, 'created_at' => now()->toIso8601String(), 'closed_at' => null, 'user' => ['login' => 'quelquun']],
                ['number' => 8, 'title' => 'Une PR', 'html_url' => 'https://github.com/x/y/pull/8', 'pull_request' => [], 'labels' => [], 'comments' => 0, 'created_at' => now()->toIso8601String()],
            ]),
        ]);
    }

    public function test_les_pages_admin_demandent_une_connexion(): void
    {
        foreach (['/admin', '/admin/boite', '/admin/contenu', '/admin/statistiques', '/admin/messages', '/admin/bugs'] as $url) {
            $this->get($url)->assertRedirect('/login');
        }
        $this->post('/admin/zero-utilisateurs')->assertRedirect('/login');
        $this->post('/admin/zero-visiteurs')->assertRedirect('/login');
        $this->post('/admin/zero-visiteurs', ['annuler' => 1])->assertRedirect('/login');
        $this->put('/admin/contenu', [])->assertRedirect('/login');
        $this->get('/login')->assertRedirect('/admin/connexion');
        $this->get('/admin/connexion')->assertOk()->assertSee('Espace admin')
            ->assertHeader('Content-Security-Policy', SecurityHeaders::CSP_ADMIN);
    }

    public function test_connexion_avec_le_compte_admin(): void
    {
        User::create(['name' => 'Admin', 'email' => 'admin@example.com', 'password' => Hash::make('un-mot-de-passe')]);

        $this->post('/admin/connexion', ['email' => 'admin@example.com', 'password' => 'mauvais'])
            ->assertRedirect()->assertSessionHasErrors('email');
        $this->assertGuest();

        $this->post('/admin/connexion', ['email' => 'admin@example.com', 'password' => 'un-mot-de-passe', 'remember' => '1'])
            ->assertRedirect('/admin');
        $this->assertAuthenticated();
        $this->get('/admin')->assertOk()->assertSee('Vue d\'ensemble', false)->assertSee('Boîte de réception')->assertSee('Contenu du site')
            ->assertHeader('Content-Security-Policy', SecurityHeaders::CSP_ADMIN);

        $this->post('/admin/deconnexion')->assertRedirect('/admin/connexion');
        $this->assertGuest();
    }

    public function test_statistiques_de_pressgo(): void
    {
        $u = app(Stats::class)->usage(30);
        $this->assertSame(9, $u['visits']);
        // 2 × 12 (iPhone, site) + 1 × 3 (PDF, app) + 1000 au plus pour un signal (faux compteur)
        $this->assertSame(24 + 3 + 1000, $u['images']);
        $this->assertSame(1024, $u['images_site']);
        $this->assertSame(3, $u['images_app']);
        $this->assertSame(['Photo trop lourde' => 1000, 'Photos iPhone → JPG' => 24, 'PDF trop lourd' => 3], $u['intents']);
        $this->assertSame(['Tout dans un seul fichier' => 2, 'Une image depuis la liste' => 1], $u['methods']);
        // 3 lancements + 2 premières ouvertures (comptées aussi comme actives) ; « /test » ignoré
        $this->assertSame(5, $u['today']);
        $this->assertSame(2, $u['installs']);
        $this->assertSame(['1.1.0' => 5], $u['versions']);
        // installateurs seulement (PressGo_Setup.exe)
        $this->assertSame(17, app(Stats::class)->downloads()['downloads']);
    }

    public function test_pages_admin_connecte(): void
    {
        $this->actingAs(User::factory()->create());
        $m = Message::create(['type' => 'idee', 'body' => 'Une idée <script>x</script>', 'status' => 'nouveau']);

        // Vue d'ensemble : chiffres clés, graphiques par jour et tout ce qu'avait la page Statistiques
        $this->get('/admin')->assertOk()->assertSee('Images converties')
            ->assertSee('1'."\u{202F}".'027')->assertSee('Visiteurs uniques')->assertSee('Une personne est comptée une fois par jour, sans cookie.')
            ->assertSee("Utilisateurs de l'appli (par jour)")->assertSee('Téléchargements')
            ->assertSee('Visiteurs uniques par jour')->assertSee('Images converties par jour')->assertSee('Nouvelles installations par jour')
            ->assertSee('Téléchargements par jour')
            ->assertSee('Photos iPhone → JPG')->assertSee('PDF trop lourd')->assertSee('Tout dans un seul fichier')
            ->assertSee("Dans l'appli Windows")->assertSee('France')
            ->assertSee('v1.1.0')->assertSee('dernière')->assertSee('v1.0.0')
            ->assertSee(route('admin.refresh'), false)->assertSee(route('admin.zero'), false)->assertSee(route('admin.zero.usage'), false);
        foreach ([7, 30, 90, 365] as $d) {
            $this->get('/admin?jours='.$d)->assertOk()->assertSee('Images converties par jour');
        }
        $this->assertDatabaseHas('download_snapshots', ['version' => 'v1.1.0', 'count' => 12]);

        // Boîte de réception : messages du site et bugs GitHub dans la même liste
        $this->get('/admin/boite')->assertOk()->assertSee('Une idée')->assertDontSee('<script>x</script>', false)
            ->assertSee(route('admin.messages.show', $m), false)
            ->assertSee('GitHub #7')->assertSee('La photo &lt;b&gt;bloque&lt;/b&gt;', false)->assertDontSee('Une PR')
            // pastille du menu : 1 message pas lu + 1 bug ouvert
            ->assertSee('<span class="nb" title="messages pas encore lus et bugs ouverts">2</span>', false);
        $this->get('/admin/boite?filtre=site')->assertOk()->assertSee('Une idée')->assertDontSee('GitHub #7');
        $this->get('/admin/boite?filtre=site&statut=regle')->assertOk()->assertDontSee('Une idée')->assertSee('Aucun message avec ce filtre.');
        $this->get('/admin/boite?filtre=github')->assertOk()->assertDontSee('Une idée')->assertSee('GitHub #7');
        $this->get('/admin/boite?filtre=non-lus')->assertOk()->assertSee('Une idée')->assertSee('GitHub #7');
        $m->update(['status' => 'en_cours']);
        $this->get('/admin/boite?filtre=non-lus')->assertOk()->assertDontSee('Une idée');

        $this->get('/admin/contenu')->assertOk()->assertSee('Bandeau d\'annonce', false)->assertSee('Est-ce que PressGo compte quelque chose ?');
    }

    public function test_les_anciennes_adresses_menent_aux_nouvelles_pages(): void
    {
        $this->actingAs(User::factory()->create());
        $this->get('/admin/statistiques?jours=90')->assertStatus(301)->assertRedirect('/admin?jours=90');
        $this->get('/admin/statistiques')->assertRedirect('/admin?jours=30');
        $this->get('/admin/messages')->assertStatus(301)->assertRedirect('/admin/boite?filtre=site');
        $this->get('/admin/messages?statut=nouveau')->assertRedirect('/admin/boite?filtre=non-lus');
        $this->get('/admin/messages?statut=regle&type=bug')->assertRedirect('/admin/boite?filtre=site&statut=regle&type=bug');
        $this->get('/admin/bugs')->assertStatus(301)->assertRedirect('/admin/boite?filtre=github');
        $this->post('/admin/boite/actualiser')->assertRedirect();
    }

    public function test_evolution_par_rapport_a_la_periode_d_avant(): void
    {
        $stats = app(Stats::class);
        // les signaux du faux GoatCounter sont tous d'aujourd'hui : rien sur la période d'avant
        $this->assertSame(['visits' => 0, 'launches' => 0, 'images' => 0], $stats->previousUsage(30));
        // une remise à zéro récente : on ne compare plus ce qu'elle touche
        $stats->setVisitsZero();
        $p = $stats->previousUsage(30);
        $this->assertNull($p['visits']);
        $this->assertSame(0, $p['images']);
        $stats->setUsageZero();
        $this->assertNull($stats->previousUsage(30));
    }

    public function test_sans_cle_goatcounter_un_message_clair(): void
    {
        config(['services.goatcounter.token' => null]);
        $this->actingAs(User::factory()->create());
        $this->get('/admin')->assertOk()->assertSee('Clé GoatCounter manquante')->assertSee('v1.1.0');
    }

    public function test_message_changer_etat_et_note(): void
    {
        $this->actingAs(User::factory()->create());
        $m = Message::create(['type' => 'bug', 'body' => 'Bug', 'email' => 'a@b.fr', 'status' => 'nouveau']);

        $this->get("/admin/messages/{$m->id}")->assertOk()->assertSee('mailto:a%40b.fr', false)->assertSee('Site web')
            ->assertSee(route('admin.inbox'), false)->assertSee('Supprimer le message');
        $this->patch("/admin/messages/{$m->id}", ['status' => 'regle'])->assertRedirect();
        $this->patch("/admin/messages/{$m->id}", ['note' => 'Corrigé en 1.1.1'])->assertRedirect();
        $this->assertSame('regle', $m->fresh()->status);
        $this->assertSame('Corrigé en 1.1.1', $m->fresh()->note);
        $this->delete("/admin/messages/{$m->id}")->assertRedirect('/admin/boite');
        $this->assertSame(0, Message::count());
    }

    public function test_limite_de_connexion_par_ip_et_par_email(): void
    {
        $this->assertNotNull(RateLimiter::limiter('login'));
        $route = collect(Route::getRoutes()->getRoutes())->first(fn ($r) => $r->getName() === 'admin.login.post');
        $this->assertContains('throttle:login', $route->gatherMiddleware());

        for ($i = 0; $i < 5; $i++) {
            $this->post('/admin/connexion', ['email' => 'x@example.com', 'password' => 'faux'])->assertRedirect();
        }
        $this->post('/admin/connexion', ['email' => 'x@example.com', 'password' => 'faux'])->assertStatus(429);

        // même adresse e-mail depuis d'autres IP : bloquée après 20 essais dans l'heure
        for ($i = 0; $i < 15; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '10.1.0.'.$i])
                ->post('/admin/connexion', ['email' => 'X@example.com', 'password' => 'faux'])->assertRedirect();
        }
        $this->withServerVariables(['REMOTE_ADDR' => '10.2.0.1'])
            ->post('/admin/connexion', ['email' => 'x@example.com', 'password' => 'faux'])->assertStatus(429);
    }

    public function test_remise_a_zero_des_telechargements_survit_au_vidage_du_cache(): void
    {
        $this->actingAs(User::factory()->create());
        $this->post('/admin/zero')->assertRedirect();
        $this->assertDatabaseHas('settings', ['key' => 'downloads_zero']);

        Cache::flush();
        $stats = app(Stats::class);
        $this->assertNotNull($stats->downloadsZero());
        $this->assertSame(0, $stats->downloadsSinceZero()['downloads']);

        $this->post('/admin/zero', ['annuler' => 1])->assertRedirect();
        $this->assertDatabaseMissing('settings', ['key' => 'downloads_zero']);
        $this->assertSame(17, app(Stats::class)->downloadsSinceZero()['downloads']);
    }

    public function test_remise_a_zero_du_compteur(): void
    {
        $this->actingAs(User::factory()->create());
        $this->post('/admin/zero-utilisateurs')->assertRedirect();
        $this->assertDatabaseHas('settings', ['key' => 'usage_zero']);
        $this->get('/admin')->assertSee('Comptés depuis le '.now()->format('d/m/Y'));
        $this->post('/admin/zero-utilisateurs', ['annuler' => 1])->assertRedirect();
        $this->assertDatabaseMissing('settings', ['key' => 'usage_zero']);
    }

    public function test_remise_a_zero_des_visiteurs_du_site(): void
    {
        $this->actingAs(User::factory()->create());
        $this->get('/admin')->assertSee('Visiteurs uniques comptés depuis le premier signal reçu.')
            ->assertSee('Les visiteurs du site seront comptés à partir de maintenant', false);
        $this->get('/admin')->assertSee(route('admin.zero.visits'), false);
        $this->assertSame(9, app(Stats::class)->usage(30)['visits']);

        // les visites d'avant la remise à zéro ne comptent plus ; le reste n'est pas touché
        $this->post('/admin/zero-visiteurs')->assertRedirect();
        $this->assertDatabaseHas('settings', ['key' => 'visits_zero']);
        $this->assertDatabaseMissing('settings', ['key' => 'usage_zero']);
        $u = app(Stats::class)->usage(30);
        $this->assertSame(0, $u['visits']);
        $this->assertSame(0, $u['visits_today']);
        $this->assertSame(1027, $u['images']);
        $this->assertSame(5, $u['today']);
        $this->assertNotNull($u['visits_zero_at']);
        $this->assertNull($u['zero_at']);
        $this->get('/admin')->assertSee('Visiteurs uniques comptés depuis le '.now()->format('d/m/Y'));

        // annuler : tout est recompté
        $this->post('/admin/zero-visiteurs', ['annuler' => 1])->assertRedirect();
        $this->assertDatabaseMissing('settings', ['key' => 'visits_zero']);
        $this->assertSame(9, app(Stats::class)->usage(30)['visits']);
    }

    public function test_remise_a_zero_du_compteur_ne_touche_pas_les_visiteurs(): void
    {
        $this->actingAs(User::factory()->create());
        $this->post('/admin/zero-utilisateurs')->assertRedirect();
        $u = app(Stats::class)->usage(30);
        $this->assertSame(9, $u['visits']);
        $this->assertSame(0, $u['images']);
        $this->assertSame(0, $u['today']);

        // les deux remises à zéro et leurs annulations sont indépendantes
        $this->post('/admin/zero-visiteurs')->assertRedirect();
        $this->assertSame(0, app(Stats::class)->usage(30)['visits']);
        $this->post('/admin/zero-utilisateurs', ['annuler' => 1])->assertRedirect();
        $u = app(Stats::class)->usage(30);
        $this->assertSame(0, $u['visits']);
        $this->assertSame(1027, $u['images']);
        $this->assertDatabaseHas('settings', ['key' => 'visits_zero']);
    }
}
