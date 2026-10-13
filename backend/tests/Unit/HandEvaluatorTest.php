<?php

namespace Tests\Unit;

use App\Services\Poker\HandEvaluator;
use PHPUnit\Framework\TestCase;

class HandEvaluatorTest extends TestCase
{
    private function cards(string $spec): array
    {
        $suits = ['S' => 'spades', 'H' => 'hearts', 'D' => 'diamonds', 'C' => 'clubs'];

        return array_map(
            fn (string $card) => ['suit' => $suits[substr($card, -1)], 'value' => substr($card, 0, -1)],
            explode(' ', $spec),
        );
    }

    private function best(string $spec): array
    {
        return (new HandEvaluator())->best($this->cards($spec));
    }

    public function test_it_names_every_category(): void
    {
        $this->assertSame('Royal Flush', $this->best('AS KS QS JS 10S 2D 3C')['name']);
        $this->assertSame('Straight Flush', $this->best('9H 8H 7H 6H 5H AD AC')['name']);
        $this->assertSame('Four of a Kind', $this->best('7S 7H 7D 7C KS 2D 3C')['name']);
        $this->assertSame('Full House', $this->best('KS KH KD 4C 4S 2D 3C')['name']);
        $this->assertSame('Flush', $this->best('AH 9H 7H 4H 2H KD QC')['name']);
        $this->assertSame('Straight', $this->best('9S 8H 7D 6C 5S 2D 2C')['name']);
        $this->assertSame('Three of a Kind', $this->best('QS QH QD 9C 4S 2D 3C')['name']);
        $this->assertSame('Two Pair', $this->best('JS JH 4D 4C AS 2D 7C')['name']);
        $this->assertSame('Pair', $this->best('10S 10H 8D 6C 4S 2D 3C')['name']);
        $this->assertSame('High Card', $this->best('AS JH 8D 6C 4S 2D 3H')['name']);
    }

    public function test_categories_rank_in_order(): void
    {
        $hands = [
            'AS JH 8D 6C 4S',
            '10S 10H 8D 6C 4S',
            'JS JH 4D 4C AS',
            'QS QH QD 9C 4S',
            '9S 8H 7D 6C 5S',
            'AH 9H 7H 4H 2H',
            'KS KH KD 4C 4S',
            '7S 7H 7D 7C KS',
            '9H 8H 7H 6H 5H',
        ];

        for ($i = 1; $i < count($hands); $i++) {
            $this->assertGreaterThan(0, HandEvaluator::compare($this->best($hands[$i])['score'], $this->best($hands[$i - 1])['score']), $hands[$i]);
        }
    }

    public function test_the_wheel_is_a_five_high_straight(): void
    {
        $wheel = $this->best('AS 2H 3D 4C 5S KD QC');
        $sixHigh = $this->best('2H 3D 4C 5S 6H KD QC');

        $this->assertSame('Straight', $wheel['name']);
        $this->assertSame([HandEvaluator::STRAIGHT, 5], $wheel['score']);
        $this->assertGreaterThan(0, HandEvaluator::compare($sixHigh['score'], $wheel['score']));
    }

    public function test_kickers_break_ties(): void
    {
        $aceKicker = $this->best('KS KH AD 7C 4S 2D 3C');
        $queenKicker = $this->best('KD KC QD 7H 4H 2S 3S');

        $this->assertGreaterThan(0, HandEvaluator::compare($aceKicker['score'], $queenKicker['score']));
    }

    public function test_identical_hands_from_the_board_tie(): void
    {
        $board = 'AS KS QD JC 10H';

        $this->assertSame(0, HandEvaluator::compare($this->best("$board 2C 3D")['score'], $this->best("$board 4C 5D")['score']));
    }

    public function test_it_picks_the_best_five_of_seven(): void
    {
        $best = $this->best('2H 2D 2C KS KH KD 9S');

        $this->assertSame([HandEvaluator::FULL_HOUSE, 13, 2], $best['score']);
        $this->assertCount(5, $best['cards']);
    }
}
