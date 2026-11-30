<?php

namespace App\Http\Controllers;

use App\Support\SitePage;

/** Pages publiques : le convertisseur (accueil) et « Nous écrire ». */
class PageController extends Controller
{
    public function show(string $page)
    {
        abort_unless(isset(SitePage::FILES[$page]), 404);

        return response(SitePage::render($page), 200, ['Content-Type' => 'text/html; charset=UTF-8']);
    }
}
