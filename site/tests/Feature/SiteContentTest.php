<?php

namespace Tests\Feature;

use App\Models\Setting;
use App\Models\User;
use App\Support\SiteContent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SiteContentTest extends TestCase
{
    use RefreshDatabase;

    public function test_sans_contenu_en_base_l_accueil_garde_le_texte_d_origine(): void
    {
        Setting::query()->delete();
        SiteContent::flush();

        $this->get('/')->assertOk()
            ->assertSee('Tes photos, prêtes à <em>envoyer</em>', false)
            ->assertSee('Quel choix pour quoi ?')
            ->assertSee('<strong>Jamais tes photos</strong>', false)
            ->assertSee('<a href="https://www.goatcounter.com" rel="noopener" target="_blank">GoatCounter</a>', false)
            ->assertSee('<p class="count-row"><span id="countState" class="muted"></span>', false)
            ->assertDontSee('id="pg-bn"', false);
    }

    public function test_le_contenu_modifie_dans_l_admin_s_affiche_sur_le_site(): void
    {
        $this->actingAs(User::factory()->create());
        $this->put('/admin/contenu', [
            'banner' => ['on' => '1', 'style' => 'warning', 'text' => 'Nouvelle <b>version</b>', 'link' => 'https://example.com/v'],
            'hero' => ['title' => 'Titre du site', 'title_em' => 'en couleur', 'lead' => 'Sous-titre'],
            'faq' => [
                ['q' => 'Question <script>alert(1)</script> ?', 'a' => "Réponse <strong>en gras</strong> <img src=x onerror=alert(1)>\n\nDeuxième paragraphe"],
                ['q' => 'Est-ce compté ?', 'a' => 'Oui', 'compteur' => '1'],
                ['q' => '', 'a' => ''],
            ],
        ])->assertRedirect('/admin/contenu');
        SiteContent::flush();

        $this->assertCount(2, SiteContent::faq());
        $this->get('/')->assertOk()
            ->assertSee('Titre du site <em>en couleur</em>', false)->assertSee('Sous-titre')
            ->assertSee('id="pg-bn"', false)
            ->assertSee('Nouvelle &lt;b&gt;version&lt;/b&gt;', false)
            ->assertSee('href="https://example.com/v"', false)
            ->assertSee('Réponse <strong>en gras</strong> &lt;img', false)
            ->assertSee('</p><p>Deuxième paragraphe', false)
            ->assertSee('<summary>Est-ce compté ?</summary><p>Oui</p><p class="count-row">', false)
            ->assertDontSee('<script>alert(1)</script>', false)
            ->assertDontSee('<img src=x', false)
            ->assertDontSee('Quel choix pour quoi ?');
        // le bandeau est aussi sur « Nous écrire »
        $this->get('/contact.html')->assertOk()->assertSee('id="pg-bn"', false);
    }

    public function test_sans_question_compteur_le_bouton_reste_dans_la_page(): void
    {
        SiteContent::set('faq', [['q' => 'Une seule question', 'a' => 'Réponse']]);
        SiteContent::flush();
        // app.js a besoin de #countBtn : il reste, caché
        $this->get('/')->assertSee('<p class="count-row" hidden>', false);
    }

    public function test_le_lien_du_bandeau_doit_etre_une_adresse_web(): void
    {
        $this->actingAs(User::factory()->create());
        $this->put('/admin/contenu', [
            'banner' => ['on' => '1', 'style' => 'info', 'text' => 'Salut', 'link' => 'javascript:alert(1)'],
            'hero' => ['title' => 'T', 'lead' => 'L'],
        ])->assertSessionHasErrors('banner.link');
        $this->assertNull(SiteContent::safeUrl('javascript:alert(1)'));
        $this->assertSame('<a href="https://ok.example" rel="noopener" target="_blank">x</a>', SiteContent::rich('<a href="https://ok.example">x</a>'));
        $this->assertSame('&lt;a href=&quot;javascript:alert(1)&quot;&gt;x&lt;/a&gt;', SiteContent::rich('<a href="javascript:alert(1)">x</a>'));
    }

    public function test_une_faq_videe_revient_a_celle_d_origine(): void
    {
        SiteContent::set('faq', []);
        SiteContent::flush();
        $this->get('/')->assertSee('C&#039;est quoi un fichier ZIP ?', false);
    }

    public function test_titre_et_faq_a_jour_apres_les_migrations(): void
    {
        // la base installée avant la refonte gardait l'ancien titre et l'ancienne FAQ : les migrations les remettent à jour
        $this->assertSame('Tes photos, prêtes à', SiteContent::hero()['title']);
        $this->assertContains('Où est mon fichier ?', array_column(SiteContent::faq(), 'q'));
        $this->get('/')->assertOk()->assertSee('Où est mon fichier ?')->assertDontSee('Que veux-tu faire avec tes photos');
    }
}
