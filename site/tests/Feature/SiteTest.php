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
        // schéma animé de l'accueil : les 6 cas, la boîte « Ton choix »
        foreach (['iphone', 'mail', 'pdfsmall', 'pdf', 'other', 'recto'] as $cas) {
            $r->assertSee('data-case="'.$cas.'"', false);
        }
        $r->assertSee('Clique sur ton cas')
            // écran tactile : des consignes adaptées
            ->assertSee('<span class="touch">Choisis ton cas</span>', false)
            ->assertSee('Touche ici pour choisir tes photos')
            // zone de dépôt atteignable au clavier, avec un nom
            ->assertSee('<label class="dz" for="pick" id="fluxDrop" tabindex="0" role="button" aria-label="Choisir mes photos (ou les glisser ici)">', false)
            // « Exemple » tant que rien n'est choisi
            ->assertSee('<span id="fluxTete">Exemple</span>', false)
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
            ->assertSee('id="dlBar"', false)->assertSee('id="dlWarn"', false)
            ->assertSee('<script src="theme.js"></script>', false);
    }

    public function test_recto_verso_pivoter_et_partager(): void
    {
        $this->get('/')->assertOk()
            ->assertSee('<button type="button" class="chip" data-case="recto"><i></i>Recto/verso sur une page</button>', false)
            ->assertSee('id="rectoNeed"', false)
            ->assertSee('id="dlShare" hidden>Partager</button>', false)
            ->assertSee('<strong>Recto/verso sur une page</strong>', false);
        $this->get('/en/index.html')->assertOk()
            ->assertSee('data-case="recto"><i></i>Front &amp; back on one page</button>', false)
            ->assertSee('id="dlShare" hidden>Share</button>', false);
        $app = file_get_contents(public_path('app.js'));
        foreach (["id: 'recto'", 'buildRectoPdf(', 'data-rot=', "tr('Faire pivoter', 'Rotate')", 'navigator.canShare', 'navigator.share(', "'AbortError'"] as $bout) {
            $this->assertStringContainsString($bout, $app);
        }
        $this->assertStringContainsString('export async function buildRectoPdf(', file_get_contents(public_path('pdf.js')));
        $this->assertStringContainsString('setRotation(', file_get_contents(public_path('pdf-merge.js')));
        $this->assertStringContainsString("id: 'recto'", file_get_contents(public_path('flux.js')));
    }

    public function test_rogner(): void
    {
        $app = file_get_contents(public_path('app.js'));
        foreach (["import { openCrop, loadImg } from './crop.js'", 'data-crop=', 'crop: it.crop || null', 'cropRect(W, H, crop)'] as $bout) {
            $this->assertStringContainsString($bout, $app);
        }
        $this->assertStringContainsString('export async function openCrop(', file_get_contents(public_path('crop.js')));
        $this->assertStringContainsString('export function cropRect(', file_get_contents(public_path('convert-core.js')));
        // hors ligne : la fenêtre « Rogner » est gardée par le service worker
        $this->assertStringContainsString("'crop.js'", file_get_contents(public_path('sw.js')));
    }

    public function test_pied_de_page_et_aide_windows(): void
    {
        foreach (['/', '/contact.html', '/en/index.html', '/en/contact.html'] as $page) {
            $this->get($page)->assertOk()
                ->assertSee('href="https://webxdev.cloud/#outils"', false)
                ->assertSee('href="https://webxdev.cloud/#pourquoi"', false)
                ->assertDontSee('<a href="#">', false);
        }
        // guillemets avec espaces insécables : « … » ne se coupe pas en fin de ligne
        $this->get('/')->assertSee("clique «\u{00A0}Informations complémentaires\u{00A0}», puis «\u{00A0}Exécuter quand même\u{00A0}»", false);
        $this->get('/en/index.html')->assertSee('click “More info”, then “Run anyway”', false);
    }

    public function test_les_noms_des_choix_sont_les_memes_partout(): void
    {
        $html = $this->get('/')->getContent();
        foreach (['Photos iPhone', 'Photo trop lourde', 'PDF trop lourd', 'Mettre en un seul PDF', 'Changer le format'] as $nom) {
            $this->assertStringContainsString('<i></i>'.$nom.'</button>', $html);
            $this->assertStringContainsString("'".$nom."'", file_get_contents(public_path('app.js')));
            $this->assertStringContainsString("'".$nom."'", file_get_contents(public_path('flux.js')));
        }
        $this->assertStringNotContainsString('Mes photos iPhone ne s', $html);
        $this->assertStringContainsString('<summary>Où est mon fichier ?</summary>', $html);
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
            ->assertSee('<button type="button" class="chip" data-case="pdf"><i></i>Mettre en un seul PDF</button>', false)
            ->assertDontSee('Papiers à scanner')
            ->assertSee('<strong>Mettre en un seul PDF</strong> : plusieurs PDF et photos réunis en un seul document', false)
            ->assertSee('Un PDF y devient une image par page.');
        $this->assertSame(6, substr_count($this->get('/')->getContent(), 'class="chip" data-case='));

        // appli : libellés du cas, fusion avec pdf-lib (hébergé ici), pages en images avec pdf.js
        $app = file_get_contents(public_path('app.js'));
        foreach (["side: 'Mettre en un seul PDF'", "small: 'PDF et photos'", "title: 'Mettre en un seul PDF'", "sub: 'Range les pages avec les flèches.'",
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
