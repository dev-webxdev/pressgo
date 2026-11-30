<?php

namespace Tests\Feature;

use App\Models\Message;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FeedbackTest extends TestCase
{
    use RefreshDatabase;

    public function test_le_formulaire_garde_le_message(): void
    {
        // comme contact.js : formulaire simple, réponse en JSON
        $this->post('/contact', [
            'type' => 'bug', 'message' => 'La 2e photo reste bloquée.', 'email' => 'test@example.com',
            'website' => '', 'elapsed' => '12.5',
        ], ['Accept' => 'application/json', 'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0'])
            ->assertOk()->assertJson(['ok' => true]);

        $m = Message::sole();
        $this->assertSame('bug', $m->type);
        $this->assertSame('La 2e photo reste bloquée.', $m->body);
        $this->assertSame('test@example.com', $m->email);
        $this->assertSame('nouveau', $m->status);
        $this->assertSame('Site web', $m->source());
        $this->assertSame('Chrome sur Windows', $m->browser());
    }

    public function test_les_sujets_de_la_page(): void
    {
        foreach (['idea' => 'idee', 'question' => 'question', 'other' => 'autre', '' => 'autre'] as $kind => $type) {
            Message::query()->delete();
            $this->postJson('/contact', ['type' => $kind, 'message' => 'Salut', 'elapsed' => 10])->assertOk();
            $this->assertSame($type, Message::sole()->type);
        }
    }

    public function test_message_de_l_app_windows(): void
    {
        $r = $this->post('/contact', ['type' => 'idea', 'message' => 'Recadrer ?', 'version' => '1.1.0', 'elapsed' => 10],
            ['Origin' => 'http://tauri.localhost', 'Accept' => 'application/json'])->assertOk();
        $this->assertSame('http://tauri.localhost', $r->headers->get('Access-Control-Allow-Origin'));
        $this->assertSame('App Windows 1.1.0', Message::sole()->source());

        // un autre site ne peut pas lire la réponse
        $r = $this->postJson('/contact', ['message' => 'x', 'elapsed' => 10], ['Origin' => 'https://autre-site.example']);
        $this->assertNull($r->headers->get('Access-Control-Allow-Origin'));

        $this->call('OPTIONS', '/contact', [], [], [], ['HTTP_ORIGIN' => 'http://tauri.localhost'])
            ->assertNoContent()->assertHeader('Access-Control-Allow-Origin', 'http://tauri.localhost');
    }

    public function test_le_champ_piege_bloque_les_robots_sans_rien_garder(): void
    {
        $this->postJson('/contact', ['message' => 'spam', 'website' => 'http://spam.example', 'elapsed' => 10])
            ->assertOk()->assertJson(['ok' => true]);
        $this->postJson('/contact', ['message' => 'trop rapide', 'elapsed' => 0.5])->assertOk();
        $this->assertSame(0, Message::count());
    }

    public function test_message_vide_ou_email_invalide_refuse(): void
    {
        $this->postJson('/contact', ['message' => '  ', 'elapsed' => 10])->assertStatus(422)->assertJson(['error' => 'empty']);
        $this->postJson('/contact', ['message' => 'Salut', 'email' => 'pas-un-email', 'elapsed' => 10])->assertStatus(422)->assertJson(['error' => 'email']);
        $this->assertSame(0, Message::count());
    }

    public function test_plafond_du_jour_tous_visiteurs_confondus(): void
    {
        config(['site.feedback_daily_cap' => 2]);
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.1'])->postJson('/contact', ['message' => 'Un', 'elapsed' => 10])->assertOk();
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.2'])->postJson('/contact', ['message' => 'Deux', 'elapsed' => 10])->assertOk();
        $this->withServerVariables(['REMOTE_ADDR' => '10.0.0.3'])
            ->postJson('/contact', ['message' => 'Trois', 'elapsed' => 10])->assertStatus(429)->assertJson(['ok' => false, 'error' => 'rate']);
        $this->assertSame(2, Message::count());
    }

    public function test_aucun_cookie_et_trop_de_messages_d_un_coup(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $r = $this->postJson('/contact', ['message' => "Message $i", 'elapsed' => 10])->assertOk();
            $this->assertEmpty($r->headers->getCookies());
        }
        $this->postJson('/contact', ['message' => 'Un de trop', 'elapsed' => 10])->assertStatus(429);
        $this->assertSame(5, Message::count());
    }
}
