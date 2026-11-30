<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// messages envoyés depuis la page « Nous écrire » (site ou app Windows)
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('messages', function (Blueprint $table) {
            $table->id();
            $table->string('type', 10)->default('autre'); // bug, idee, question, autre
            $table->string('title', 120)->nullable();
            $table->text('body')->nullable();
            $table->string('email', 150)->nullable();
            $table->string('app_version', 30)->nullable();
            $table->string('lang', 5)->nullable();
            $table->string('user_agent', 400)->nullable();
            $table->string('status', 10)->default('nouveau'); // nouveau, en_cours, regle
            $table->text('note')->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('messages');
    }
};
