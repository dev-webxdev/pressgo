<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Total de téléchargements d'une version un jour donné (relevé par « stats:releve »). */
class DownloadSnapshot extends Model
{
    protected $fillable = ['date', 'version', 'count'];

    protected $casts = ['count' => 'integer'];
}
