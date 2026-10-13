<?php

namespace App\Services\Poker;

use App\Services\Deck;
use Generator;

class HandEvaluator
{
    public const HIGH_CARD = 0;
    public const PAIR = 1;
    public const TWO_PAIR = 2;
    public const THREE_OF_A_KIND = 3;
    public const STRAIGHT = 4;
    public const FLUSH = 5;
    public const FULL_HOUSE = 6;
    public const FOUR_OF_A_KIND = 7;
    public const STRAIGHT_FLUSH = 8;

    private const NAMES = [
        'High Card', 'Pair', 'Two Pair', 'Three of a Kind', 'Straight',
        'Flush', 'Full House', 'Four of a Kind', 'Straight Flush',
    ];

    public function best(array $cards): array
    {
        $best = null;

        foreach ($this->combinations($cards, 5) as $five) {
            $score = $this->scoreFive($five);

            if ($best === null || self::compare($score, $best['score']) > 0) {
                $best = ['score' => $score, 'cards' => $five];
            }
        }

        $best['name'] = $best['score'] === [self::STRAIGHT_FLUSH, 14] ? 'Royal Flush' : self::NAMES[$best['score'][0]];

        return $best;
    }

    public static function compare(array $a, array $b): int
    {
        foreach ($a as $index => $value) {
            if (!isset($b[$index]) || $value !== $b[$index]) {
                return $value <=> ($b[$index] ?? -1);
            }
        }

        return count($a) <=> count($b);
    }

    private function scoreFive(array $cards): array
    {
        $ranks = array_map(Deck::rank(...), $cards);
        rsort($ranks);

        $isFlush = count(array_unique(array_column($cards, 'suit'))) === 1;
        $straightHigh = $this->straightHigh($ranks);

        $counts = array_count_values($ranks);
        uksort($counts, fn ($a, $b) => [$counts[$b], $b] <=> [$counts[$a], $a]);
        $groups = array_keys($counts);
        $sizes = array_values($counts);

        return match (true) {
            $isFlush && $straightHigh !== null => [self::STRAIGHT_FLUSH, $straightHigh],
            $sizes[0] === 4                    => [self::FOUR_OF_A_KIND, ...$groups],
            $sizes === [3, 2]                  => [self::FULL_HOUSE, ...$groups],
            $isFlush                           => [self::FLUSH, ...$ranks],
            $straightHigh !== null             => [self::STRAIGHT, $straightHigh],
            $sizes[0] === 3                    => [self::THREE_OF_A_KIND, ...$groups],
            $sizes[1] === 2                    => [self::TWO_PAIR, ...$groups],
            $sizes[0] === 2                    => [self::PAIR, ...$groups],
            default                            => [self::HIGH_CARD, ...$ranks],
        };
    }

    private function straightHigh(array $ranks): ?int
    {
        $unique = array_values(array_unique($ranks));

        return match (true) {
            count($unique) !== 5           => null,
            $unique[0] - $unique[4] === 4  => $unique[0],
            $unique === [14, 5, 4, 3, 2]   => 5,
            default                        => null,
        };
    }

    private function combinations(array $items, int $size): Generator
    {
        if ($size === 0) {
            yield [];
            return;
        }

        for ($i = 0; $i <= count($items) - $size; $i++) {
            foreach ($this->combinations(array_slice($items, $i + 1), $size - 1) as $rest) {
                yield [$items[$i], ...$rest];
            }
        }
    }
}
