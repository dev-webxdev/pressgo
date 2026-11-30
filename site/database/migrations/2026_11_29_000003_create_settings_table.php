<?php

use App\Support\SiteContent;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// contenu du site modifiable depuis l'admin (bandeau, FAQ, titre de l'accueil)
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('settings', function (Blueprint $table) {
            $table->id();
            $table->string('key', 50)->unique();
            $table->longText('value')->nullable();
            $table->timestamps();
        });

        // on part du texte actuel du site : rien ne change tant qu'on ne modifie rien
        foreach (SiteContent::defaults() as $key => $value) {
            DB::table('settings')->insert([
                'key' => $key,
                'value' => json_encode($value, JSON_UNESCAPED_UNICODE),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('settings');
    }
};
