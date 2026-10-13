<?php

namespace App\Services\Poker;

use App\Models\PokerSeat;
use App\Models\PokerTable;
use App\Models\User;
use App\Services\Deck;
use Illuminate\Support\Collection;
use LogicException;

class PokerGame
{
    public const TURN_SECONDS = 30;
    public const IDLE_SECONDS = 45;
    private const NEXT_HAND_DELAY = 3;
    private const SHOWDOWN_DELAY = 6;
    private const MAX_MISSED_TURNS = 2;
    private const MAX_LOG = 8;
    private const STREETS = ['preflop', 'flop', 'turn', 'river'];

    public array $state;
    public array $seats;
    private array $removedSeats = [];

    public function __construct(
        public readonly PokerTable $table,
        Collection $seats,
        private readonly HandEvaluator $evaluator,
    ) {
        $this->seats = $seats->keyBy('seat')->sortKeys()->all();
        $this->state = $table->state ?? [
            'stage'        => 'waiting',
            'hand_no'      => 0,
            'dealer'       => null,
            'next_hand_at' => null,
            'players'      => [],
            'board'        => [],
            'results'      => null,
            'log'          => [],
        ];
    }

    public function inHand(): bool
    {
        return in_array($this->state['stage'], self::STREETS, true);
    }

    public function isLive(int $seatNo): bool
    {
        return $this->inHand() && isset($this->state['players'][$seatNo]) && !$this->state['players'][$seatNo]['folded'];
    }

    public function advance(int $now): void
    {
        for ($steps = 0; $steps < 100 && $this->step($now); $steps++);
    }

    private function step(int $now): bool
    {
        foreach ($this->seats as $seatNo => $seat) {
            if (($seat->last_seen_at?->getTimestamp() ?? 0) < $now - self::IDLE_SECONDS && !$this->isLive($seatNo)) {
                $this->removeSeat($seatNo);
                return true;
            }
        }

        if ($this->inHand()) {
            if ($now < $this->state['deadline']) {
                return false;
            }
            $this->timeOut($now);
            return true;
        }

        $nextHandAt = $this->state['next_hand_at'];

        if (count($this->eligibleSeats()) < 2) {
            $this->state['next_hand_at'] = null;
            return $nextHandAt !== null;
        }

        if ($nextHandAt === null) {
            $this->state['next_hand_at'] = $now + self::NEXT_HAND_DELAY;
        } elseif ($now >= $nextHandAt) {
            $this->startHand($now);
        } else {
            return false;
        }

        return true;
    }

    private function startHand(int $now): void
    {
        $eligible = $this->eligibleSeats();
        $dealer = $this->nextInOrder($eligible, $this->state['dealer']);
        $smallBlind = count($eligible) === 2 ? $dealer : $this->nextInOrder($eligible, $dealer);
        $bigBlind = $this->nextInOrder($eligible, $smallBlind);
        $deck = Deck::shuffled();
        $handNo = $this->state['hand_no'] + 1;

        $players = [];
        foreach ($eligible as $seatNo) {
            $players[$seatNo] = [
                'name'      => $this->seats[$seatNo]->user->username,
                'hole'      => [array_pop($deck), array_pop($deck)],
                'bet'       => 0,
                'committed' => 0,
                'folded'    => false,
                'all_in'    => false,
                'acted'     => false,
            ];
        }

        $this->state = [
            'stage'        => 'preflop',
            'hand_no'      => $handNo,
            'dealer'       => $dealer,
            'small_blind'  => $smallBlind,
            'big_blind'    => $bigBlind,
            'next_hand_at' => null,
            'deck'         => $deck,
            'board'        => [],
            'players'      => $players,
            'current_bet'  => $this->table->big_blind,
            'min_raise'    => $this->table->big_blind,
            'turn'         => null,
            'deadline'     => null,
            'results'      => null,
            'log'          => ["Hand #{$handNo}"],
        ];

        $this->putChips($smallBlind, min($this->seats[$smallBlind]->stack, $this->table->small_blind));
        $this->putChips($bigBlind, min($this->seats[$bigBlind]->stack, $this->table->big_blind));
        $this->log("{$players[$smallBlind]['name']} posts small blind, {$players[$bigBlind]['name']} posts big blind");
        $this->progress($bigBlind, $now);
    }

    public function act(int $seatNo, string $action, ?int $amount, int $now): void
    {
        abort_unless($this->inHand() && $this->state['turn'] === $seatNo, 422, 'It is not your turn');

        $this->applyAction($seatNo, $action, $amount, $now);
        $this->seats[$seatNo]->missed_turns = 0;
    }

    public function leave(int $seatNo, int $now): void
    {
        if ($this->isLive($seatNo)) {
            $this->fold($seatNo);

            if ($this->state['turn'] === $seatNo || count($this->liveSeats()) === 1) {
                $this->progress($seatNo, $now);
            }
        }

        $this->removeSeat($seatNo);
    }

    private function applyAction(int $seatNo, string $action, ?int $amount, int $now): void
    {
        $player = $this->state['players'][$seatNo];
        $stack = $this->seats[$seatNo]->stack;
        $toCall = $this->state['current_bet'] - $player['bet'];
        $allInTo = $player['bet'] + $stack;

        match ($action) {
            'fold'   => $this->fold($seatNo),
            'check'  => $toCall > 0 ? abort(422, 'You cannot check, there is a bet to call') : $this->log("{$player['name']} checks"),
            'call'   => $toCall > 0 ? $this->call($seatNo, min($toCall, $stack)) : abort(422, 'There is nothing to call'),
            'raise'  => $this->raiseTo($seatNo, $amount ?? abort(422, 'A raise needs an amount')),
            'all_in' => $allInTo > $this->state['current_bet'] ? $this->raiseTo($seatNo, $allInTo) : $this->call($seatNo, $stack),
        };

        $this->state['players'][$seatNo]['acted'] = true;
        $this->progress($seatNo, $now);
    }

    private function fold(int $seatNo): void
    {
        $this->state['players'][$seatNo]['folded'] = true;
        $this->log("{$this->state['players'][$seatNo]['name']} folds");
    }

    private function call(int $seatNo, int $amount): void
    {
        $this->putChips($seatNo, $amount);
        $this->log("{$this->state['players'][$seatNo]['name']} calls ".number_format($amount).$this->allInSuffix($seatNo));
    }

    private function raiseTo(int $seatNo, int $to): void
    {
        $player = $this->state['players'][$seatNo];
        $currentBet = $this->state['current_bet'];
        $maxTo = $player['bet'] + $this->seats[$seatNo]->stack;
        $minTo = $currentBet + $this->state['min_raise'];

        abort_if($to <= $currentBet, 422, 'A raise must be more than the current bet');
        abort_if($to > $maxTo, 422, 'You do not have enough chips');
        abort_if($to < $minTo && $to < $maxTo, 422, 'The minimum raise is to '.number_format($minTo));

        $this->state['min_raise'] = max($this->state['min_raise'], $to - $currentBet);
        $this->state['current_bet'] = $to;

        foreach ($this->state['players'] as $otherSeat => $other) {
            if ($otherSeat !== $seatNo && !$other['folded'] && !$other['all_in']) {
                $this->state['players'][$otherSeat]['acted'] = false;
            }
        }

        $this->putChips($seatNo, $to - $player['bet']);
        $verb = $currentBet === 0 ? 'bets' : 'raises to';
        $this->log("{$player['name']} {$verb} ".number_format($to).$this->allInSuffix($seatNo));
    }

    private function timeOut(int $now): void
    {
        $seatNo = $this->state['turn'];
        $player = $this->state['players'][$seatNo];

        $this->log("{$player['name']} ran out of time");
        $this->applyAction($seatNo, $this->state['current_bet'] > $player['bet'] ? 'fold' : 'check', null, $now);

        $seat = $this->seats[$seatNo] ?? null;
        if ($seat && ++$seat->missed_turns >= self::MAX_MISSED_TURNS) {
            $seat->sitting_out = true;
            $this->log("{$player['name']} is sitting out");
        }
    }

    private function progress(int $fromSeat, int $now): void
    {
        $live = $this->liveSeats();

        if (count($live) === 1) {
            $this->awardUncontested($live[0], $now);
            return;
        }

        $canAct = array_values(array_filter($live, fn (int $seatNo) => !$this->state['players'][$seatNo]['all_in']));

        if (!$this->roundComplete($canAct)) {
            $this->state['turn'] = $this->nextToAct($fromSeat);
            $this->state['deadline'] = $now + self::TURN_SECONDS;
            return;
        }

        foreach ($this->state['players'] as $seatNo => $player) {
            $this->state['players'][$seatNo]['bet'] = 0;
            $this->state['players'][$seatNo]['acted'] = false;
        }
        $this->state['current_bet'] = 0;
        $this->state['min_raise'] = $this->table->big_blind;

        if ($this->state['stage'] === 'river') {
            $this->showdown($now);
            return;
        }

        $this->state['stage'] = self::STREETS[array_search($this->state['stage'], self::STREETS, true) + 1];
        for ($dealt = $this->state['stage'] === 'flop' ? 3 : 1; $dealt > 0; $dealt--) {
            $this->state['board'][] = array_pop($this->state['deck']);
        }

        $this->progress($this->state['dealer'], $now);
    }

    private function roundComplete(array $canAct): bool
    {
        $currentBet = $this->state['current_bet'];

        if (count($canAct) <= 1) {
            return $canAct === [] || $this->state['players'][$canAct[0]]['bet'] >= $currentBet;
        }

        foreach ($canAct as $seatNo) {
            $player = $this->state['players'][$seatNo];
            if (!$player['acted'] || $player['bet'] < $currentBet) {
                return false;
            }
        }

        return true;
    }

    private function nextToAct(int $fromSeat): int
    {
        $order = array_keys($this->state['players']);
        sort($order);

        for ($i = 0, $seatNo = $fromSeat; $i < count($order); $i++) {
            $seatNo = $this->nextInOrder($order, $seatNo);
            $player = $this->state['players'][$seatNo];

            if (!$player['folded'] && !$player['all_in'] && (!$player['acted'] || $player['bet'] < $this->state['current_bet'])) {
                return $seatNo;
            }
        }

        throw new LogicException('No player can act');
    }

    private function awardUncontested(int $winner, int $now): void
    {
        $pot = array_sum(array_column($this->state['players'], 'committed'));
        $this->seats[$winner]->stack += $pot;
        $this->log("{$this->state['players'][$winner]['name']} wins ".number_format($pot));
        $this->state['results'] = ['pots' => [['amount' => $pot, 'winners' => [$winner], 'hand' => null]], 'shown' => []];
        $this->finishHand($now);
    }

    private function showdown(int $now): void
    {
        $best = [];
        $shown = [];

        foreach ($this->liveSeats() as $seatNo) {
            $best[$seatNo] = $this->evaluator->best([...$this->state['players'][$seatNo]['hole'], ...$this->state['board']]);
            $shown[$seatNo] = ['hand' => $best[$seatNo]['name'], 'cards' => $best[$seatNo]['cards']];
        }

        $results = [];

        foreach ($this->buildPots() as $pot) {
            $winners = [];
            $topScore = null;

            foreach ($pot['eligible'] as $seatNo) {
                $comparison = $topScore === null ? 1 : HandEvaluator::compare($best[$seatNo]['score'], $topScore);

                if ($comparison > 0) {
                    $topScore = $best[$seatNo]['score'];
                    $winners = [$seatNo];
                } elseif ($comparison === 0) {
                    $winners[] = $seatNo;
                }
            }

            $winners = $this->orderFromDealer($winners);
            $share = intdiv($pot['amount'], count($winners));

            foreach ($winners as $index => $seatNo) {
                $this->seats[$seatNo]->stack += $share + ($index === 0 ? $pot['amount'] % count($winners) : 0);
            }

            $handName = $best[$winners[0]]['name'];
            $names = implode(' & ', array_map(fn ($seatNo) => $this->state['players'][$seatNo]['name'], $winners));
            $this->log("{$names} ".(count($winners) > 1 ? 'split' : 'wins').' '.number_format($pot['amount'])." with {$handName}");
            $results[] = ['amount' => $pot['amount'], 'winners' => $winners, 'hand' => $handName];
        }

        $this->state['results'] = ['pots' => $results, 'shown' => $shown];
        $this->finishHand($now);
    }

    private function buildPots(): array
    {
        $players = $this->state['players'];
        $levels = array_unique(array_filter(array_column($players, 'committed')));
        sort($levels);

        $pots = [];
        $previous = 0;

        foreach ($levels as $level) {
            $amount = 0;
            $eligible = [];

            foreach ($players as $seatNo => $player) {
                $amount += max(0, min($player['committed'], $level) - $previous);

                if (!$player['folded'] && $player['committed'] >= $level) {
                    $eligible[] = $seatNo;
                }
            }

            $last = count($pots) - 1;

            if ($last >= 0 && ($eligible === [] || $pots[$last]['eligible'] === $eligible)) {
                $pots[$last]['amount'] += $amount;
            } else {
                $pots[] = ['amount' => $amount, 'eligible' => $eligible];
            }

            $previous = $level;
        }

        return $pots;
    }

    private function finishHand(int $now): void
    {
        $this->state = [
            ...$this->state,
            'stage'        => 'showdown',
            'turn'         => null,
            'deadline'     => null,
            'deck'         => [],
            'next_hand_at' => $now + self::SHOWDOWN_DELAY,
        ];
    }

    public function removeSeat(int $seatNo): void
    {
        $seat = $this->seats[$seatNo];

        if ($seat->stack > 0) {
            User::query()->whereKey($seat->user_id)->increment('total_money', $seat->stack);
        }

        $this->log("{$seat->user->username} left the table");
        $this->removedSeats[] = $seat;
        unset($this->seats[$seatNo]);
    }

    public function persist(): void
    {
        array_walk($this->removedSeats, fn (PokerSeat $seat) => $seat->delete());
        array_walk($this->seats, fn (PokerSeat $seat) => $seat->save());

        if ($this->seats === []) {
            $this->table->delete();
            return;
        }

        $this->table->update(['state' => $this->state]);
    }

    private function putChips(int $seatNo, int $amount): void
    {
        $this->seats[$seatNo]->stack -= $amount;
        $this->state['players'][$seatNo]['bet'] += $amount;
        $this->state['players'][$seatNo]['committed'] += $amount;
        $this->state['players'][$seatNo]['all_in'] = $this->seats[$seatNo]->stack === 0;
    }

    private function allInSuffix(int $seatNo): string
    {
        return $this->state['players'][$seatNo]['all_in'] ? ' (all-in)' : '';
    }

    private function liveSeats(): array
    {
        $live = array_keys(array_filter($this->state['players'], fn (array $player) => !$player['folded']));
        sort($live);

        return $live;
    }

    private function eligibleSeats(): array
    {
        return array_keys(array_filter($this->seats, fn (PokerSeat $seat) => !$seat->sitting_out && $seat->stack > 0));
    }

    private function nextInOrder(array $order, ?int $after): int
    {
        foreach ($order as $seatNo) {
            if ($after === null || $seatNo > $after) {
                return $seatNo;
            }
        }

        return $order[0];
    }

    private function orderFromDealer(array $seatNos): array
    {
        $distance = fn (int $seatNo) => ($seatNo - $this->state['dealer'] - 1 + $this->table->max_seats) % $this->table->max_seats;
        usort($seatNos, fn ($a, $b) => $distance($a) <=> $distance($b));

        return $seatNos;
    }

    private function log(string $line): void
    {
        $this->state['log'] = array_slice([...$this->state['log'], $line], -self::MAX_LOG);
    }
}
