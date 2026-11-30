<?php

namespace App\Http\Controllers;

use App\Support\SitePage;
use Illuminate\Http\Request;

/** Pages publiques : le convertisseur (accueil) et « Nous écrire », en français et en anglais (/en/). */
class PageController extends Controller
{
    public function show(Request $request, string $page)
    {
        abort_unless(isset(SitePage::FILES[$page]), 404);
        // « /en » → « /en/ » : les liens de la page anglaise (style.css, contact.html…) sont relatifs au dossier en/
        if ($page === 'en' && ! str_ends_with($request->getPathInfo(), '/') && ! str_ends_with($request->getPathInfo(), '.html')) {
            $query = $request->getQueryString();

            // away() : adresse gardée telle quelle (redirect('/en/') enlève la barre finale et tournerait en rond)
            return redirect()->away('/en/'.($query ? '?'.$query : ''), 301);
        }

        return response(SitePage::render($page), 200, ['Content-Type' => 'text/html; charset=UTF-8']);
    }
}
