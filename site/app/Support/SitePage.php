<?php

namespace App\Support;

/**
 * Pages publiques du site. Le HTML est celui de resources/pages/ (le même fichier est embarqué
 * tel quel dans l'app Windows, voir windows/copy-web.mjs) : le site y ajoute seulement le contenu
 * réglé dans l'admin, entre les repères <!-- contenu:… --> et <!-- /contenu:… -->.
 *
 * Version anglaise : resources/pages/en/ (adresses /en/…). Son titre et sa FAQ sont fixes, en anglais :
 * l'admin (Contenu du site) ne règle que la version française. Le bandeau d'annonce s'affiche sur les deux.
 */
class SitePage
{
    /** Adresse → fichier de resources/pages/. */
    public const FILES = [
        'index' => 'index.html',
        'contact' => 'contact.html',
        'en' => 'en/index.html',
        'en.contact' => 'en/contact.html',
    ];

    public static function isEnglish(string $page): bool
    {
        return str_starts_with(self::FILES[$page], 'en/');
    }

    public static function render(string $page): string
    {
        $html = (string) file_get_contents(resource_path('pages/'.self::FILES[$page]));

        // bandeau d'annonce, tout en haut de la page (rien quand il est coupé)
        $banner = trim(view('site._bandeau', ['banner' => SiteContent::banner(), 'en' => self::isEnglish($page)])->render());
        if ($banner !== '') {
            $html = preg_replace_callback('~<body[^>]*>\R?~', fn ($m) => $m[0].$banner."\n", $html, 1);
        }

        // pages anglaises : pas de repères, le texte de la page reste tel quel
        if (self::isEnglish($page)) {
            return $html;
        }

        $html = self::fill($html, 'titre', view('site._titre', ['hero' => SiteContent::hero()])->render());

        return self::fill($html, 'faq', view('site._faq', ['faq' => SiteContent::faq()])->render());
    }

    /** Remplace ce qu'il y a entre les deux repères (rien ne change si la page ne les a pas). */
    private static function fill(string $html, string $name, string $content): string
    {
        return preg_replace_callback(
            '~(<!-- contenu:'.$name.'\b[^>]*-->\R)(.*?)(\R[ \t]*<!-- /contenu:'.$name.' -->)~s',
            fn ($m) => $m[1].rtrim($content, "\r\n").$m[3],
            $html,
            1,
        );
    }
}
