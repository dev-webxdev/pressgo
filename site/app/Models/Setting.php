<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Réglage du site (clé → valeur JSON), modifié depuis « Contenu du site ». */
class Setting extends Model
{
    protected $fillable = ['key', 'value'];
}
