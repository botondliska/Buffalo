<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PokerSeat extends Model
{
    protected $fillable = ['poker_table_id', 'user_id', 'seat', 'stack', 'sitting_out', 'missed_turns', 'last_seen_at'];

    protected function casts(): array
    {
        return [
            'seat'         => 'integer',
            'stack'        => 'integer',
            'sitting_out'  => 'boolean',
            'missed_turns' => 'integer',
            'last_seen_at' => 'datetime',
        ];
    }

    public function table(): BelongsTo
    {
        return $this->belongsTo(PokerTable::class, 'poker_table_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
