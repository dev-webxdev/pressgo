<?php

namespace App\Support;

use App\Models\Setting;

/**
 * Contenu du site modifiable depuis l'admin (Contenu du site) : bandeau d'annonce, titre de l'accueil, FAQ.
 * Si la base est vide ou indisponible, le site affiche le texte d'origine ci-dessous
 * (le même que dans resources/pages/index.html, embarqué tel quel dans l'app Windows).
 */
class SiteContent
{
    private static array $memo = [];

    /** Texte d'origine du site (sert de secours et de point de départ). */
    public static function defaults(): array
    {
        return [
            'banner' => [
                'on' => false,
                'style' => 'info',
                'text' => '',
                'link' => '',
            ],
            'hero' => [
                // la fin du titre (en couleur) a sa propre ligne ; sur l'accueil, elle change selon le cas choisi
                // (« envoyer », « déposer », « imprimer », « partager ») tant qu'elle reste l'un de ces mots
                'title' => 'Tes photos, prêtes à',
                'title_em' => 'envoyer',
                'lead' => 'Convertis, allège, rassemble en PDF. Rien ne quitte ton appareil.',
            ],
            // « compteur » : la question sous laquelle se trouve le bouton « Ne pas compter mes visites »
            'faq' => [
                ['q' => 'C\'est quoi, une photo « HEIC » ?', 'a' => 'C\'est le format des photos d\'iPhone. Il prend peu de place, mais beaucoup d\'ordinateurs et de sites ne savent pas l\'ouvrir. Choisis « Photos iPhone » : elles deviennent des JPG, qui s\'ouvrent partout.'],
                ['q' => 'Mes photos sont-elles envoyées quelque part ?', 'a' => 'Non. Tout se passe dans ton navigateur, sur ton appareil. Nos serveurs ne reçoivent jamais tes images ni tes PDF. Tu peux même couper internet après avoir ouvert la page.'],
                ['q' => 'Si j\'actualise la page, je perds mes photos ?', 'a' => 'Non. PressGo garde une copie de tes photos <strong>sur ton appareil</strong> (jamais sur internet). Si tu actualises par erreur, clique sur « Reprendre » pour les retrouver. Le bouton « Tout effacer » retire aussi cette copie, et elle s\'efface seule au bout de 7 jours.'],
                ['q' => 'Où est mon fichier ?', 'a' => 'Sur ordinateur : dans ton dossier « Téléchargements » (avec l\'app Windows, il s\'ouvre tout seul). Sur iPhone : app Fichiers › Téléchargements. Sur Android : app Fichiers › Téléchargements.'],
                ['q' => 'Est-ce que PressGo compte quelque chose ?', 'a' => 'Seulement des chiffres anonymes, pour savoir si l\'outil sert : une visite par jour, et combien d\'images ont été converties ou de PDF allégés (par exemple « 12 photos iPhone » ou « 2 PDF trop lourds »). <strong>Jamais tes photos</strong>, ni leur nom, ni ton adresse, ni un identifiant. Pas de cookie. Le compteur utilisé est <a href="https://www.goatcounter.com">GoatCounter</a>.', 'compteur' => true],
                ['q' => 'Comment PressGo allège-t-il un PDF ?', 'a' => 'Choisis « PDF trop lourd », puis le poids à ne pas dépasser (1, 2, 5 ou 10 Mo). Avec <strong>Garder le texte</strong>, seules les photos à l\'intérieur sont allégées : le texte reste net et sélectionnable. Avec <strong>Compression maximale</strong>, chaque page devient une image : c\'est le plus léger, mais le texte ne peut plus être copié. Les PDF protégés par un mot de passe ne peuvent pas être allégés. Ton PDF d\'origine n\'est jamais modifié.'],
                ['q' => 'C\'est quoi un fichier ZIP ?', 'a' => 'Un seul fichier qui contient toutes tes images, comme une enveloppe. Sur ordinateur, double-clique dessus pour l\'ouvrir. Tu préfères des fichiers séparés ? Choisis « Chaque image à part ».'],
                ['q' => 'Ma photo est-elle abîmée ?', 'a' => 'On garde la meilleure qualité possible pour le poids choisi. Utilise « Comparer » : si tu ne vois pas de différence, personne ne la verra. Tes fichiers d\'origine ne sont jamais modifiés.'],
                ['q' => 'Quel choix pour quoi ?', 'a' => '<strong>Photo trop lourde</strong> : pour un mail ou un site qui refuse ta photo. <strong>PDF trop lourd</strong> : pour un PDF qu\'un site ou un mail refuse. <strong>Mettre en un seul PDF</strong> : plusieurs PDF et photos réunis en un seul document, dans l\'ordre que tu choisis. <strong>Changer le format</strong> : JPG, PNG, WebP… Un PDF y devient une image par page. <strong>Recto/verso sur une page</strong> : les 2 faces d’une carte (identité, Vitale…) sur une seule page, en PDF.'],
            ],
        ];
    }

    public static function get(string $key): mixed
    {
        if (array_key_exists($key, self::$memo)) {
            return self::$memo[$key];
        }
        $default = self::defaults()[$key] ?? null;
        $value = null;
        try {
            $raw = Setting::where('key', $key)->value('value');
            $value = $raw !== null ? json_decode($raw, true) : null;
        } catch (\Throwable) {
            // table absente ou base injoignable : le site garde son texte d'origine
        }
        if (is_array($default) && ! array_is_list($default)) {
            // réglage simple (bandeau, titre) : les champs manquants reprennent le texte d'origine
            $value = is_array($value) ? array_merge($default, array_intersect_key($value, $default)) : null;
        }

        return self::$memo[$key] = $value ?? $default;
    }

    public static function set(string $key, mixed $value): void
    {
        Setting::updateOrCreate(['key' => $key], ['value' => json_encode($value, JSON_UNESCAPED_UNICODE)]);
        unset(self::$memo[$key]);
        // les pages publiques en cache sont reconstruites avec le nouveau texte
        \App\Http\Middleware\PageCache::flush();
    }

    public static function banner(): array
    {
        return self::get('banner');
    }

    public static function hero(): array
    {
        $hero = self::get('hero');
        // un titre vidé par erreur ne laisse pas l'accueil sans titre
        $d = self::defaults()['hero'];
        if (trim($hero['title'].$hero['title_em']) === '') {
            $hero['title'] = $d['title'];
            $hero['title_em'] = $d['title_em'];
        }
        if (trim($hero['lead']) === '') {
            $hero['lead'] = $d['lead'];
        }

        return $hero;
    }

    public static function faq(): array
    {
        $faq = self::get('faq');
        $faq = is_array($faq) ? array_values(array_filter($faq, fn ($f) => is_array($f) && trim($f['q'] ?? '') !== '' && trim($f['a'] ?? '') !== '')) : [];

        return $faq ?: self::defaults()['faq'];
    }

    /**
     * Réponse de la FAQ en HTML sûr : tout est échappé, sauf quelques balises simples
     * (<strong>, <em>, <b>, <i>, <br>) et les liens <a href="https://…">texte</a>.
     */
    public static function rich(string $text): string
    {
        $html = e($text);
        $html = preg_replace('~&lt;(/?)(strong|em|b|i)&gt;~i', '<$1$2>', $html);
        $html = preg_replace('~&lt;br\s*/?&gt;~i', '<br>', $html);

        $html = preg_replace_callback(
            '~&lt;a\s+href=(?:&quot;|&#039;)(https?://[^\s&]+)(?:&quot;|&#039;)(?:(?!&gt;).)*&gt;(.*?)&lt;/a&gt;~is',
            fn ($m) => '<a href="'.$m[1].'" rel="noopener" target="_blank">'.$m[2].'</a>',
            $html,
        );

        // une ligne vide = un nouveau paragraphe, un simple retour = une nouvelle ligne
        return preg_replace(['~\R{2,}~', '~\R~'], ['</p><p>', '<br>'], trim($html));
    }

    /** Lien du bandeau : seulement http(s), sinon rien. */
    public static function safeUrl(?string $url): ?string
    {
        $url = trim((string) $url);

        return preg_match('#^https?://[^\s<>"\']+$#i', $url) ? $url : null;
    }

    public static function flush(): void
    {
        self::$memo = [];
    }
}
