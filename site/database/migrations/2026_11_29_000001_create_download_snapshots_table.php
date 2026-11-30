<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// relevé quotidien des téléchargements GitHub (GitHub ne donne que des totaux cumulés)
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('download_snapshots', function (Blueprint $table) {
            $table->id();
            $table->date('date');
            $table->string('version', 50);
            $table->unsignedInteger('count');
            $table->timestamps();
            $table->unique(['date', 'version']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('download_snapshots');
    }
};
