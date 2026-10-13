<?php

namespace App\Services;

use Random\Randomizer;

class Deck
{
    public const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
    public const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

    public static function shuffled(): array
    {
        $cards = [];

        foreach (self::SUITS as $suit) {
            foreach (self::VALUES as $value) {
                $cards[] = ['suit' => $suit, 'value' => $value];
            }
        }

        return (new Randomizer())->shuffleArray($cards);
    }

    public static function rank(array $card): int
    {
        return array_search($card['value'], self::VALUES, true) + 2;
    }
}
