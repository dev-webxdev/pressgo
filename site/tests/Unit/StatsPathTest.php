<?php

namespace Tests\Unit;

use App\Services\GitHub;
use App\Services\Stats;
use PHPUnit\Framework\TestCase;

class StatsPathTest extends TestCase
{
    public function test_chemins_envoyes_par_stats_js(): void
    {
        $this->assertSame(['kind' => 'site'], Stats::parsePath('/site'));
        $this->assertSame(['kind' => 'app', 'version' => '1.1.0'], Stats::parsePath('/app/1.1.0'));
        $this->assertSame(['kind' => 'installation', 'version' => '1.0.0'], Stats::parsePath('/installation/1.0.0'));
        $this->assertSame(['kind' => 'app', 'version' => '?'], Stats::parsePath('/app/?'));
        $this->assertSame(['kind' => 'images', 'intent' => 'iphone', 'where' => 'site', 'n' => 12], Stats::parsePath('/images/iphone/site/12'));
        $this->assertSame(['kind' => 'images', 'intent' => 'pdf', 'where' => 'app', 'n' => 1000], Stats::parsePath('/images/pdf/app/5000'));
        $this->assertSame(['kind' => 'telechargement', 'method' => 'zip', 'where' => 'site'], Stats::parsePath('/telechargement/zip/site'));
        // nouveaux : le choix « Recto/verso sur une page » et le partage depuis le téléphone
        $this->assertSame(['kind' => 'images', 'intent' => 'recto', 'where' => 'site', 'n' => 2], Stats::parsePath('/images/recto/site/2'));
        $this->assertSame(['kind' => 'telechargement', 'method' => 'partage', 'where' => 'site'], Stats::parsePath('/telechargement/partage/site'));
        $this->assertSame('Recto/verso sur une page', Stats::INTENTS['recto']);
        $this->assertArrayHasKey('partage', Stats::METHODS);
        foreach (['/test', '/', '/images/iphone/ailleurs/3', '/images/iphone/site/x', '/sites', '/app'] as $p) {
            $this->assertNull(Stats::parsePath($p), $p);
        }
    }

    public function test_seul_l_installateur_est_compte(): void
    {
        $this->assertTrue(GitHub::isInstaller('PressGo_Setup.exe'));
        $this->assertFalse(GitHub::isInstaller('pressgo.exe'));
        $this->assertFalse(GitHub::isInstaller('latest.json'));
    }
}
