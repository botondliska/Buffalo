<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens;

    protected $fillable = ['username', 'password', 'lifetime_clicks', 'total_money', 'google_id', 'email', 'avatar_url'];

    protected $hidden = ['password', 'remember_token', 'google_id', 'drop_queue', 'drop_budget', 'rolls_synced_at', 'blackjack_state'];

    protected function casts(): array
    {
        return [
            'password'        => 'hashed',
            'lifetime_clicks' => 'integer',
            'total_money'     => 'integer',
            'drop_budget'     => 'integer',
            'drop_queue'      => 'array',
            'blackjack_state' => 'array',
            'rolls_synced_at' => 'datetime',
        ];
    }

    public function locked(): static
    {
        return static::query()->lockForUpdate()->findOrFail($this->getKey());
    }
}
