<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

/**
 * Crée (ou met à jour) le compte de l'espace admin. Le mot de passe est tapé ici, sans s'afficher,
 * et n'est enregistré que chiffré (jamais en clair).
 */
class CreerAdmin extends Command
{
    protected $signature = 'admin:creer';

    protected $description = 'Crée ou met à jour le compte de l\'espace admin';

    public function handle(): int
    {
        $email = $this->ask('Adresse e-mail de connexion');
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('Adresse e-mail invalide.');

            return self::FAILURE;
        }
        $password = $this->secret('Mot de passe (au moins 10 caractères, il ne s\'affiche pas)');
        if (mb_strlen((string) $password) < 10) {
            $this->error('Mot de passe trop court : au moins 10 caractères.');

            return self::FAILURE;
        }
        if ($this->secret('Retape le mot de passe') !== $password) {
            $this->error('Les deux mots de passe ne sont pas identiques.');

            return self::FAILURE;
        }
        User::updateOrCreate(['email' => $email], ['name' => 'Admin', 'password' => Hash::make($password)]);
        $this->info('Compte admin prêt : connecte-toi sur /admin.');

        return self::SUCCESS;
    }
}
