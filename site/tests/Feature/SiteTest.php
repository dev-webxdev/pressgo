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
            ->assertSee('Tes photos, prêtes à <em>envoyer</em>', false)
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
        $this->get('/index.html')->assertOk()->assertSee('Tes photos, prêtes à');
        $this->get('/contact.html')->assertOk()->assertSee('Nous écrire')->assertSee('<script type="module" src="contact.js"></script>', false);
        $this->get('/contact.html?sujet=bug')->assertOk();
        $this->get('/statistiques.html')->assertRedirect('/admin/statistiques');
        $this->get('/une-page-qui-n-existe-pas')->assertRedirect('/');
    }

    public function test_l_en_tete_mene_a_un_bug_une_idee(): void
    {
        foreach (['/', '/contact.html'] as $page) {
            $this->get($page)->assertOk()
                ->assertSee('class="btn l sm hd-contact" href="contact.html"', false)
                ->assertSee('<span class="tl-long">Un bug ? Une idée ?</span>', false)
                ->assertSee('id="themeBtn"', false)
                // pied de page : le même lien
                ->assertSee('<a href="contact.html"', false);
        }
        // pas de « Choisir mes photos » dans l'en-tête de l'accueil
        $html = $this->get('/')->getContent();
        $header = substr($html, strpos($html, '<header'), strpos($html, '</header>') - strpos($html, '<header'));
        $this->assertStringNotContainsString('Choisir mes photos', $header);
        $this->get('/contact.html')->assertSee('aria-current="page" aria-label="Un bug ? Une idée ?"', false);
    }

    public function test_l_accueil_a_les_cinq_cas_et_l_appli(): void
    {
        $r = $this->get('/')->assertOk();
        // schéma animé de l'accueil : les 5 cas, la boîte « Ton choix »
        foreach (['iphone', 'mail', 'pdfsmall', 'pdf', 'other'] as $cas) {
            $r->assertSee('data-case="'.$cas.'"', false);
        }
        $r->assertSee('Clique sur ton cas')
            ->assertSee('<label class="dz" for="pick" id="fluxDrop">', false)
            ->assertSee('Ton choix')
            // l'appli : liste des cas, zone de dépôt, liste, comparaison, résultat, téléchargement
            ->assertSee('id="intents"', false)
            ->assertSee('<label class="drop" id="drop" for="pick">', false)
            ->assertSee('<input id="pick" type="file" multiple', false)
            ->assertSee('<ul class="files" id="files"></ul>', false)
            ->assertSee('id="restoreYes"', false)->assertSee('id="restoreNo"', false)
            ->assertSee('id="clearAll"', false)
            ->assertSee('id="compare"', false)->assertSee('data-z="fit"', false)
            ->assertSee('id="howZip"', false)->assertSee('id="howEach"', false)->assertSee('id="howPdf"', false)
            ->assertSee('id="dlGo"', false)
            ->assertSee('0 photo envoyée sur internet')
            ->assertSee('<script src="theme.js"></script>', false);
    }

    public function test_les_reperes_du_contenu_restent_dans_la_page(): void
    {
        // l'admin (Contenu du site) remplace ce qu'il y a entre ces repères
        $html = file_get_contents(resource_path('pages/index.html'));
        foreach (['titre', 'faq'] as $bloc) {
            $this->assertStringContainsString('<!-- contenu:'.$bloc.' ', $html);
            $this->assertStringContainsString('<!-- /contenu:'.$bloc.' -->', $html);
        }
        $this->get('/')->assertSee('<!-- contenu:faq', false)->assertSee('<!-- /contenu:faq -->', false)
            ->assertSee('<!-- contenu:titre', false)->assertSee('<!-- /contenu:titre -->', false);
    }

    public function test_une_vraie_icone_favicon_ico(): void
    {
        // Coolify (et les navigateurs) chargent /favicon.ico : servi par nginx depuis public/
        $ico = file_get_contents(public_path('favicon.ico'));
        $this->assertGreaterThan(1000, strlen($ico));
        $this->assertSame("\x00\x00\x01\x00", substr($ico, 0, 4)); // en-tête d'un fichier .ico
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

    public function test_fusionner_des_pdf_et_des_pdf_en_images(): void
    {
        // accueil : le cas « Fusionner » (5 cas en tout) et la FAQ qui l'explique
        $this->get('/')->assertOk()
            ->assertSee('<button type="button" class="chip" data-case="pdf"><i></i>Fusionner des PDF</button>', false)
            ->assertDontSee('Papiers à scanner')
            ->assertSee('<strong>Fusionner en un PDF</strong> : plusieurs PDF et photos réunis en un seul document', false)
            ->assertSee('Un PDF y devient une image par page.');
        $this->assertSame(5, substr_count($this->get('/')->getContent(), 'class="chip" data-case='));

        // appli : libellés du cas, fusion avec pdf-lib (hébergé ici), pages en images avec pdf.js
        $app = file_get_contents(public_path('app.js'));
        foreach (["side: 'Fusionner en un PDF'", "small: 'PDF et photos'", "title: 'Réunir en un seul PDF'", "sub: 'Range les pages avec les flèches.'",
            "loadLib('./pdf-merge.js')", 'lib.pdfPages(', "'documents-fusionnes_'", '-page-${k + 1}', "'PDF → JPG, PNG'",
            "{ v: 0, label: 'Sans limite' }", "'Taille du PDF'", "'+ alléger si tu veux'", 'function scheduleMerge(', 'await shrinkPdf(new File([blob]',
            'lib.firstPage(it.file, 640)', "S.intent === 'pdf' && todo === 1", "'0 fichier envoyé sur internet'"] as $bout) {
            $this->assertStringContainsString($bout, $app);
        }
        $merge = file_get_contents(public_path('pdf-merge.js'));
        $this->assertStringContainsString("from './vendor/pdf-lib.min.js'", $merge);
        $this->assertStringContainsString('export async function mergePdf(', $merge);
        $this->assertStringContainsString('export async function countPages(', $merge);
        $this->assertStringContainsString('export async function pdfPages(', file_get_contents(public_path('pdf-raster.js')));
        $this->assertStringContainsString('export async function firstPage(', file_get_contents(public_path('pdf-raster.js')));
        // « Fusionner » avec un seul fichier : on demande un 2e fichier, ou on propose juste d'alléger
        $this->get('/')->assertSee('id="mergeNeed" hidden>Ajoute au moins un 2e fichier à fusionner.', false)->assertSee('id="justSlim"', false);
        // hors ligne : le nouveau script est gardé par le service worker
        $this->assertStringContainsString("'pdf-merge.js'", file_get_contents(public_path('sw.js')));
    }
}
