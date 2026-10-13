<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class BlackjackService
{
    public function current(User $user): ?array
    {
        $user->refresh();

        return $user->blackjack_state ? $this->view($user, $user->blackjack_state) : null;
    }

    public function deal(User $user, int $bet): array
    {
        return $this->withLockedUser($user, function (User $user) use ($bet) {
            abort_if($user->blackjack_state, 422, 'Finish your current hand first');
            abort_if($user->total_money < $bet, 422, 'Insufficient funds');

            $user->total_money -= $bet;
            $deck = Deck::shuffled();
            $state = [
                'bet'    => $bet,
                'player' => [array_pop($deck), array_pop($deck)],
                'dealer' => [array_pop($deck), array_pop($deck)],
                'deck'   => $deck,
            ];

            if ($this->score($state['player']) === 21) {
                return $this->settle($user, $state, $this->score($state['dealer']) === 21 ? 'push_blackjack' : 'blackjack');
            }

            return $this->save($user, $state);
        });
    }

    public function hit(User $user): array
    {
        return $this->withLockedUser($user, function (User $user) {
            $state = $this->activeState($user);
            $state['player'][] = array_pop($state['deck']);

            return $this->score($state['player']) > 21
                ? $this->settle($user, $state, 'bust')
                : $this->save($user, $state);
        });
    }

    public function stand(User $user): array
    {
        return $this->withLockedUser($user, function (User $user) {
            $state = $this->activeState($user);

            while ($this->score($state['dealer']) < 17) {
                $state['dealer'][] = array_pop($state['deck']);
            }

            $dealer = $this->score($state['dealer']);
            $player = $this->score($state['player']);

            return $this->settle($user, $state, match (true) {
                $dealer > 21      => 'dealer_bust',
                $dealer > $player => 'dealer_wins',
                $dealer < $player => 'win',
                default           => 'push',
            });
        });
    }

    private function settle(User $user, array $state, string $outcome): array
    {
        $payout = match ($outcome) {
            'win', 'dealer_bust'     => $state['bet'] * 2,
            'blackjack'              => intdiv($state['bet'] * 5, 2),
            'push', 'push_blackjack' => $state['bet'],
            default                  => 0,
        };

        $user->total_money += $payout;
        $user->blackjack_state = null;
        $user->save();

        return $this->view($user, $state, $outcome, $payout);
    }

    private function save(User $user, array $state): array
    {
        $user->blackjack_state = $state;
        $user->save();

        return $this->view($user, $state);
    }

    private function view(User $user, array $state, ?string $outcome = null, int $payout = 0): array
    {
        $finished = $outcome !== null;

        return [
            'status'       => $finished ? 'finished' : 'playing',
            'outcome'      => $outcome,
            'bet_amount'   => $state['bet'],
            'payout'       => $payout,
            'player_hand'  => $state['player'],
            'player_score' => $this->score($state['player']),
            'dealer_hand'  => $finished ? $state['dealer'] : [$state['dealer'][0], null],
            'dealer_score' => $finished ? $this->score($state['dealer']) : null,
            'new_balance'  => $user->total_money,
        ];
    }

    private function activeState(User $user): array
    {
        abort_unless($user->blackjack_state, 422, 'No hand in progress');

        return $user->blackjack_state;
    }

    private function withLockedUser(User $user, callable $callback): array
    {
        return DB::transaction(fn () => $callback($user->locked()));
    }

    private function score(array $hand): int
    {
        $score = 0;
        $aces = 0;

        foreach ($hand as $card) {
            $rank = Deck::rank($card);
            $score += match (true) {
                $rank === 14 => 11,
                $rank > 10   => 10,
                default      => $rank,
            };
            $aces += $rank === 14 ? 1 : 0;
        }

        for (; $score > 21 && $aces > 0; $aces--) {
            $score -= 10;
        }

        return $score;
    }
}
