<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class GameService
{
    private const RED_NUMBERS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
    private const SLOT_REEL = ['7', 'BAR', 'BELL', 'STAR', 'CHERRY', 'LEMON', 'CHERRY', 'STAR', 'LEMON', 'BELL'];
    private const SLOT_TRIPLE_RATIOS = ['7' => 100, 'BAR' => 40, 'BELL' => 25, 'STAR' => 15, 'CHERRY' => 10, 'LEMON' => 6];

    public function spinRoulette(User $user, int $bet, string $type, string|int $value): array
    {
        $number = random_int(0, 36);
        $color = match (true) {
            $number === 0                                => 'green',
            in_array($number, self::RED_NUMBERS, true) => 'red',
            default                                      => 'black',
        };

        $won = match ($type) {
            'straight' => $number === (int) $value,
            'color'    => $color === $value,
            'parity'   => $number !== 0 && ($number % 2 === 0) === ($value === 'even'),
            'range'    => $number !== 0 && ($number <= 18) === ($value === 'low'),
            'dozen'    => $number !== 0 && intdiv($number - 1, 12) + 1 === (int) $value,
            'column'   => $number !== 0 && ($number - (int) $value) % 3 === 0,
        };
        $ratio = match ($type) {
            'straight'        => 35,
            'dozen', 'column' => 2,
            default           => 1,
        };
        $payout = $won ? $bet * ($ratio + 1) : 0;

        return [
            'number'       => $number,
            'color'        => $color,
            'won'          => $won,
            'bet_amount'   => $bet,
            'bet_type'     => $type,
            'bet_value'    => $value,
            'payout_ratio' => $ratio,
            'payout'       => $payout,
            'new_balance'  => $this->settle($user, $bet, $payout),
        ];
    }

    public function spinSlots(User $user, int $bet): array
    {
        $symbols = array_map(fn () => self::SLOT_REEL[random_int(0, count(self::SLOT_REEL) - 1)], range(1, 3));
        $counts = array_count_values($symbols);
        arsort($counts);
        $topCount = reset($counts);
        $topSymbol = (string) key($counts);

        [$ratio, $winType] = match (true) {
            $topCount === 3                        => [self::SLOT_TRIPLE_RATIOS[$topSymbol], 'triple'],
            $topCount === 2 && $topSymbol === '7'  => [5, 'double-seven'],
            $topCount === 2                        => [2, 'double'],
            in_array('CHERRY', $symbols, true)     => [1, 'single-cherry'],
            default                                => [0, 'none'],
        };
        $payout = $ratio > 0 ? $bet * ($ratio + 1) : 0;

        return [
            'symbols'      => $symbols,
            'won'          => $ratio > 0,
            'win_type'     => $winType,
            'bet_amount'   => $bet,
            'payout_ratio' => $ratio,
            'payout'       => $payout,
            'new_balance'  => $this->settle($user, $bet, $payout),
        ];
    }

    private function settle(User $user, int $bet, int $payout): int
    {
        return DB::transaction(function () use ($user, $bet, $payout) {
            $user = $user->locked();
            abort_if($user->total_money < $bet, 422, 'Insufficient funds');
            $user->total_money += $payout - $bet;
            $user->save();

            return $user->total_money;
        });
    }
}
