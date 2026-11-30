<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Support\SiteContent;
use Illuminate\Http\Request;

/** Contenu du site modifiable sans toucher au code : bandeau d'annonce, titre de l'accueil, FAQ. */
class ContentController extends Controller
{
    public function edit()
    {
        return view('admin.content', [
            'banner' => SiteContent::banner(),
            'hero' => SiteContent::hero(),
            'faq' => SiteContent::faq(),
        ]);
    }

    public function update(Request $request)
    {
        $data = $request->validate([
            'banner.on' => ['nullable', 'boolean'],
            'banner.style' => ['required', 'in:info,warning'],
            'banner.text' => ['nullable', 'string', 'max:300', 'required_if_accepted:banner.on'],
            'banner.link' => ['nullable', 'url:http,https', 'max:300'],
            'hero.title' => ['required', 'string', 'max:120'],
            'hero.title_em' => ['nullable', 'string', 'max:120'],
            'hero.lead' => ['required', 'string', 'max:400'],
            'faq' => ['nullable', 'array', 'max:40'],
            'faq.*.q' => ['nullable', 'string', 'max:200'],
            'faq.*.a' => ['nullable', 'string', 'max:2000'],
            'faq.*.compteur' => ['nullable', 'boolean'],
        ], [
            'banner.text.required_if_accepted' => 'Écris le texte du bandeau ou désactive-le.',
            'banner.link.url' => 'Le lien doit être une adresse complète qui commence par https://',
        ], [
            'banner.text' => 'texte du bandeau', 'banner.link' => 'lien du bandeau',
            'hero.title' => 'titre', 'hero.title_em' => 'fin du titre', 'hero.lead' => 'sous-titre',
            'faq.*.q' => 'question', 'faq.*.a' => 'réponse',
        ]);

        $s = fn ($v) => trim((string) $v);
        $b = $data['banner'];
        SiteContent::set('banner', [
            'on' => (bool) ($b['on'] ?? false),
            'style' => $b['style'],
            'text' => $s($b['text'] ?? ''),
            'link' => $s($b['link'] ?? ''),
        ]);
        SiteContent::set('hero', array_map($s, array_merge(array_fill_keys(array_keys(SiteContent::defaults()['hero']), ''), $data['hero'])));

        // l'ordre des questions est celui de la page ; une question sans texte est ignorée
        $faq = collect($data['faq'] ?? [])->map(fn ($f) => array_filter([
            'q' => $s($f['q'] ?? ''),
            'a' => $s($f['a'] ?? ''),
            'compteur' => ! empty($f['compteur']) ?: null,
        ], fn ($v) => $v !== null))->filter(fn ($f) => $f['q'] !== '' && $f['a'] !== '')->values()->all();
        SiteContent::set('faq', $faq);

        return redirect()->route('admin.content')->with('ok', $faq ? 'Contenu enregistré : le site est à jour' : 'Enregistré. La FAQ est vide : le site affiche celle d\'origine');
    }
}
