<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PokerTable extends Model
{
    public const MIN_BUY_IN_BB = 20;
    public const MAX_BUY_IN_BB = 100;

    protected $fillable = ['code', 'name', 'is_private', 'small_blind', 'big_blind', 'max_seats', 'state'];

    protected function casts(): array
    {
        return [
            'is_private'  => 'boolean',
            'small_blind' => 'integer',
            'big_blind'   => 'integer',
            'max_seats'   => 'integer',
            'state'       => 'array',
        ];
    }

    public function seats(): HasMany
    {
        return $this->hasMany(PokerSeat::class)->orderBy('seat');
    }

    public function minBuyIn(): int
    {
        return $this->big_blind * self::MIN_BUY_IN_BB;
    }

    public function maxBuyIn(): int
    {
        return $this->big_blind * self::MAX_BUY_IN_BB;
    }

    public function summary(): array
    {
        return [
            ...$this->only(['code', 'name', 'is_private', 'small_blind', 'big_blind', 'max_seats']),
            'min_buy_in' => $this->minBuyIn(),
            'max_buy_in' => $this->maxBuyIn(),
        ];
    }
}
