<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // le contenu du site est mémorisé le temps d'une requête : on repart de zéro à chaque test
        \App\Support\SiteContent::flush();
    }
}
