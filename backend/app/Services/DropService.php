<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class DropService
{
    private const DROPS = [
        ['amount' => 1000, 'chance' => 100],
        ['amount' => 1000, 'chance' => 100],
        ['amount' => 1000, 'chance' => 100],
    ];
    private const QUEUE_SIZE = 100;
    private const MAX_ROLLS_PER_SECOND = 20;
    private const ROLL_BURST = 40;

    public function state(User $user): array
    {
        return $this->sync($user, 0, 0);
    }

    public function sync(User $user, int $rolls, int $claimedMoney): array
    {
        return DB::transaction(function () use ($user, $rolls, $claimedMoney) {
            $user = $user->locked();
            $queue = $user->drop_queue ?? [];
            $advance = min($rolls - $user->lifetime_clicks, count($queue), $this->allowedRolls($user));

            if ($advance > 0) {
                foreach (array_merge(...array_splice($queue, 0, $advance)) as $dropIndex) {
                    $user->drop_budget += self::DROPS[$dropIndex]['amount'];
                }
                $user->lifetime_clicks += $advance;
                $user->rolls_synced_at = now();
            }

            $credited = min($claimedMoney, $user->drop_budget);
            $user->drop_budget -= $credited;
            $user->total_money += $credited;

            while (count($queue) < self::QUEUE_SIZE) {
                $queue[] = $this->rollOutcome();
            }

            $user->drop_queue = $queue;
            $user->save();

            return [
                'totalTaps' => $user->lifetime_clicks,
                'money'     => $user->total_money,
                'credited'  => $credited,
                'drops'     => $queue,
            ];
        });
    }

    private function allowedRolls(User $user): int
    {
        return $user->rolls_synced_at === null
            ? self::QUEUE_SIZE
            : self::ROLL_BURST + max(0, now()->getTimestamp() - $user->rolls_synced_at->getTimestamp()) * self::MAX_ROLLS_PER_SECOND;
    }

    private function rollOutcome(): array
    {
        return array_keys(array_filter(self::DROPS, fn (array $drop) => random_int(1, 1000) <= $drop['chance']));
    }
}
