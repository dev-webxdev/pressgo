<?php

namespace Tests\Feature;

use App\Http\Middleware\SecurityHeaders;
use App\Support\SiteContent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SiteTest extends TestCase
{
    use RefreshDatabase;

    public function test_l_accueil_est_le_convertisseur(): void
    {
        $r = $this->get('/')->assertOk()
            ->assertSee('<title>PressGo · Convertis tes photos gratuitement</title>', false)
            ->assertSee('Que veux-tu faire avec tes photos')
            ->assertSee('<script type="module" src="app.js"></script>', false)
            ->assertSee('id="intents"', false)
            ->assertSee('Questions fréquentes')
            ->assertSee('id="countBtn"', false)
            ->assertSee('PressGo_Setup.exe', false)
            ->assertDontSee('id="pg-bn"', false);

        // en-têtes de l'ancien nginx.conf
        $this->assertSame(SecurityHeaders::CSP_SITE, $r->headers->get('Content-Security-Policy'));
        $this->assertSame('nosniff', $r->headers->get('X-Content-Type-Options'));
        $this->assertSame('no-referrer', $r->headers->get('Referrer-Policy'));
        $this->assertStringContainsString('no-cache', $r->headers->get('Cache-Control'));
        // aucun cookie pour un simple visiteur
        $this->assertEmpty($r->headers->getCookies());
    }

    public function test_les_adresses_du_site_statique_marchent_toujours(): void
    {
        $this->get('/index.html')->assertOk()->assertSee('Que veux-tu faire avec tes photos');
        $this->get('/contact.html')->assertOk()->assertSee('Nous écrire')->assertSee('<script type="module" src="contact.js"></script>', false);
        $this->get('/contact.html?sujet=bug')->assertOk();
        $this->get('/statistiques.html')->assertRedirect('/admin/statistiques');
        $this->get('/une-page-qui-n-existe-pas')->assertRedirect('/');
    }

    public function test_page_inchangee_reponse_304(): void
    {
        $etag = $this->get('/')->headers->get('ETag');
        $this->assertNotEmpty($etag);
        $this->get('/', ['If-None-Match' => $etag])->assertStatus(304);
    }

    public function test_le_texte_d_origine_est_celui_de_la_page(): void
    {
        // les textes modifiables dans l'admin partent exactement de ceux de resources/pages/index.html
        $html = html_entity_decode(file_get_contents(resource_path('pages/index.html')), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $d = SiteContent::defaults();
        $this->assertStringContainsString($d['hero']['title'], $html);
        $this->assertStringContainsString($d['hero']['lead'], $html);
        foreach ($d['faq'] as $f) {
            $this->assertStringContainsString('<summary>'.$f['q'].'</summary>', $html);
            $this->assertStringContainsString(strip_tags($f['a']), strip_tags($html));
        }
        $faq = substr($html, strpos($html, '<!-- contenu:faq'), strpos($html, '<!-- /contenu:faq') - strpos($html, '<!-- contenu:faq'));
        $this->assertCount(substr_count($faq, '<summary>'), $d['faq']);
    }
}
