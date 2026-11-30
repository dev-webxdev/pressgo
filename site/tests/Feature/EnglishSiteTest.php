<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use App\Support\SiteContent;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Version anglaise du site : /en/ et /en/contact.html (resources/pages/en/). */
class EnglishSiteTest extends TestCase
{
    use RefreshDatabase;

    /** GET en gardant la barre finale (« /en/ ») : $this->get() l'enlève avant d'envoyer la requête. */
    private function page(string $uri): TestResponse
    {
        return TestResponse::fromBaseResponse($this->app->make(Kernel::class)->handle(Request::create('http://localhost'.$uri)));
    }

    public function test_l_accueil_anglais(): void
    {
        $r = $this->page('/en/')->assertOk()
            ->assertSee('<html lang="en">', false)
            ->assertSee('<title>PressGo · Convert your photos for free</title>', false)
            ->assertSee('<meta name="description" content="Convert your images', false)
            ->assertSee('Your photos, ready to <em>send</em>', false)
            ->assertSee('Frequently asked questions')
            ->assertSee('id="countBtn"', false)
            // scripts et styles du dossier parent (les mêmes que la version française)
            ->assertSee('<script src="../lang.js"></script>', false)
            ->assertSee('<script type="module" src="../app.js"></script>', false)
            ->assertSee('<link rel="stylesheet" href="../style.css">', false)
            // retour au français
            ->assertSee('href="../" hreflang="fr" lang="fr" data-lang="fr"', false)
            ->assertDontSee('Tes photos, prêtes à');

        $this->assertSame(SecurityHeaders::CSP_SITE, $r->headers->get('Content-Security-Policy'));
        $this->assertEmpty($r->headers->getCookies());
        $this->get('/en/index.html')->assertOk()->assertSee('<html lang="en">', false);
    }

    public function test_en_sans_barre_finale_est_redirige(): void
    {
        // les liens de la page anglaise sont relatifs au dossier en/ : « /en » doit devenir « /en/ »
        $this->get('/en')->assertStatus(301)->assertHeader('Location', '/en/');
        $this->get('/en?x=1')->assertStatus(301)->assertHeader('Location', '/en/?x=1');
    }

    public function test_nous_ecrire_en_anglais(): void
    {
        $this->get('/en/contact.html')->assertOk()
            ->assertSee('<html lang="en">', false)
            ->assertSee('<title>Contact us · PressGo</title>', false)
            ->assertSee('<script type="module" src="../contact.js"></script>', false)
            ->assertSee('Send my message')
            ->assertSee('href="../contact.html" hreflang="fr"', false);
    }

    public function test_les_deux_langues_se_signalent_l_une_l_autre(): void
    {
        foreach (['/', '/en/'] as $page) {
            $this->page($page)
                ->assertSee('<link rel="alternate" hreflang="fr" href="https://pressgo.webxdev.cloud/">', false)
                ->assertSee('<link rel="alternate" hreflang="en" href="https://pressgo.webxdev.cloud/en/">', false)
                ->assertSee('<link rel="alternate" hreflang="x-default" href="https://pressgo.webxdev.cloud/">', false);
        }
        $this->get('/')->assertSee('<script src="lang.js"></script>', false)
            ->assertSee('href="en/" hreflang="en" lang="en" data-lang="en"', false);
        $this->get('/contact.html')->assertSee('href="en/contact.html" hreflang="en"', false);
    }

    public function test_le_contenu_de_l_admin_reste_sur_la_version_francaise(): void
    {
        // titre et FAQ réglés dans l'admin : en français seulement, la page anglaise garde son texte
        SiteContent::set('hero', ['title' => 'Titre admin', 'title_em' => 'ici', 'lead' => 'Sous-titre admin']);
        SiteContent::set('faq', [['q' => 'Question admin ?', 'a' => 'Réponse']]);
        SiteContent::set('banner', ['on' => true, 'style' => 'info', 'text' => 'Annonce', 'link' => '']);
        SiteContent::flush();

        $this->get('/')->assertSee('Titre admin')->assertSee('Question admin ?');
        $this->page('/en/')->assertOk()
            ->assertDontSee('Titre admin')->assertDontSee('Question admin ?')
            ->assertSee('Your photos, ready to <em>send</em>', false)
            // le bandeau d'annonce s'affiche sur les deux versions
            ->assertSee('id="pg-bn"', false)->assertSee('aria-label="Close the announcement"', false);
    }

    public function test_les_pages_anglaises_ont_les_memes_elements_que_les_francaises(): void
    {
        // app.js et contact.js cherchent les éléments par leur id : les deux versions doivent avoir exactement les mêmes
        foreach (['index.html', 'contact.html'] as $file) {
            $ids = fn ($path) => collect(preg_match_all('~\sid="([^"]+)"~', file_get_contents(resource_path('pages/'.$path)), $m) ? $m[1] : [])->sort()->values()->all();
            $this->assertSame($ids($file), $ids('en/'.$file), $file);
            $count = fn ($path, $needle) => substr_count(file_get_contents(resource_path('pages/'.$path)), $needle);
            foreach (['data-case=', 'data-fmt=', 'data-how=', 'data-z=', 'data-kind=', 'data-web', '<details>'] as $needle) {
                $this->assertSame($count($file, $needle), $count('en/'.$file, $needle), "$file : $needle");
            }
        }
    }

    public function test_hors_ligne_et_app_windows(): void
    {
        $sw = file_get_contents(public_path('sw.js'));
        foreach (["'lang.js'", "'en/'", "'en/index.html'", "'en/contact.html'"] as $f) {
            $this->assertStringContainsString($f, $sw);
        }
        $this->assertStringContainsString("join(pages, 'en')", file_get_contents(base_path('../windows/copy-web.mjs')));
        // scripts chargés par l'adresse du module (et non de la page) : ils marchent aussi depuis en/
        $app = file_get_contents(public_path('app.js'));
        $this->assertStringContainsString("new URL('./heic2any.min.js', import.meta.url)", $app);
        $this->assertStringContainsString("new URL('./sw.js', import.meta.url)", $app);
    }
}
