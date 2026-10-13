<?php

namespace App\Services\Poker;

use App\Models\PokerSeat;
use App\Models\PokerTable;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class PokerService
{
    public const SMALL_BLINDS = [5, 10, 25, 50, 100, 250, 500];
    private const MAX_SEATS = 6;
    private const SEEN_REFRESH_SECONDS = 10;
    private const UNAMBIGUOUS_CODE_CHARACTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public function __construct(private readonly HandEvaluator $evaluator) {}

    public function lobby(User $user): array
    {
        $this->settleAbandonedTables();

        return [
            'tables' => PokerTable::query()
                ->where('is_private', false)
                ->withCount('seats')
                ->latest()
                ->limit(50)
                ->get()
                ->map(fn (PokerTable $table) => [...$table->summary(), 'players' => $table->seats_count]),
            'my_table'     => PokerSeat::query()->firstWhere('user_id', $user->id)?->table->code,
            'small_blinds' => self::SMALL_BLINDS,
            'buy_in_range' => ['min_bb' => PokerTable::MIN_BUY_IN_BB, 'max_bb' => PokerTable::MAX_BUY_IN_BB],
            'balance'      => $user->refresh()->total_money,
        ];
    }

    public function create(User $user, string $name, int $smallBlind, bool $isPrivate, int $buyIn): array
    {
        $code = DB::transaction(function () use ($user, $name, $smallBlind, $isPrivate, $buyIn) {
            $this->ensureNotSeated($user);

            $table = PokerTable::create([
                'code'        => $this->uniqueCode(),
                'name'        => $name !== '' ? $name : "{$user->username}'s table",
                'is_private'  => $isPrivate,
                'small_blind' => $smallBlind,
                'big_blind'   => $smallBlind * 2,
                'max_seats'   => self::MAX_SEATS,
            ]);
            $this->seatPlayer($table, $user, $buyIn, []);

            return $table->code;
        });

        return $this->show($user, $code);
    }

    public function join(User $user, string $code, int $buyIn): array
    {
        return $this->withTable($user, $code, function (PokerGame $game) use ($user, $buyIn) {
            if ($this->seatOf($game, $user) !== null) {
                return;
            }

            $this->ensureNotSeated($user);
            $seat = $this->seatPlayer($game->table, $user, $buyIn, array_keys($game->seats));
            $game->seats[$seat->seat] = $seat->setRelation('user', $user);
            ksort($game->seats);
        });
    }

    public function rebuy(User $user, string $code, int $amount): array
    {
        return $this->withTable($user, $code, function (PokerGame $game) use ($user, $amount) {
            $seatNo = $this->requireSeat($game, $user);
            $seat = $game->seats[$seatNo];
            $max = $game->table->maxBuyIn();

            abort_if($game->isLive($seatNo), 422, 'You can add chips between hands');
            abort_if($seat->stack + $amount > $max, 422, 'You can have at most '.number_format($max).' chips at this table');

            $this->takeFromBalance($user, $amount);
            $seat->fill(['stack' => $seat->stack + $amount, 'sitting_out' => false, 'missed_turns' => 0]);
        });
    }

    public function sitIn(User $user, string $code): array
    {
        return $this->withTable($user, $code, function (PokerGame $game) use ($user) {
            $game->seats[$this->requireSeat($game, $user)]->fill(['sitting_out' => false, 'missed_turns' => 0]);
        });
    }

    public function act(User $user, string $code, string $action, ?int $amount): array
    {
        return $this->withTable($user, $code, function (PokerGame $game, int $now) use ($user, $action, $amount) {
            $game->act($this->requireSeat($game, $user), $action, $amount, $now);
        });
    }

    public function leave(User $user, string $code): array
    {
        $this->withTable($user, $code, function (PokerGame $game, int $now) use ($user) {
            $seatNo = $this->seatOf($game, $user);

            if ($seatNo !== null) {
                $game->leave($seatNo, $now);
            }
        });

        return $this->lobby($user);
    }

    public function show(User $user, string $code): array
    {
        return $this->withTable($user, $code, fn () => null);
    }

    private function settleAbandonedTables(): void
    {
        PokerSeat::query()
            ->where('last_seen_at', '<', now()->subSeconds(PokerGame::IDLE_SECONDS))
            ->distinct()
            ->pluck('poker_table_id')
            ->each(fn (int $tableId) => DB::transaction(function () use ($tableId) {
                $table = PokerTable::query()->whereKey($tableId)->lockForUpdate()->first();

                if ($table !== null) {
                    $game = $this->gameFor($table);
                    $game->advance(now()->getTimestamp());
                    $game->persist();
                }
            }));
    }

    private function withTable(User $user, string $code, callable $callback): array
    {
        return DB::transaction(function () use ($user, $code, $callback) {
            $table = PokerTable::query()->where('code', strtoupper($code))->lockForUpdate()->first();
            abort_if($table === null, 404, 'That table no longer exists');

            $game = $this->gameFor($table);
            $now = now()->getTimestamp();
            $seat = $game->seats[$this->seatOf($game, $user) ?? -1] ?? null;

            if ($seat && ($seat->last_seen_at?->getTimestamp() ?? 0) < $now - self::SEEN_REFRESH_SECONDS) {
                $seat->last_seen_at = now();
            }

            $game->advance($now);
            $callback($game, $now);
            $game->advance($now);
            $game->persist();

            return $this->view($game, $user, $now);
        });
    }

    private function gameFor(PokerTable $table): PokerGame
    {
        return new PokerGame($table, $table->seats()->with('user')->get(), $this->evaluator);
    }

    private function view(PokerGame $game, User $user, int $now): array
    {
        $state = $game->state;
        $table = $game->table;
        $mySeat = $this->seatOf($game, $user);
        $inHand = $game->inHand();
        $shown = $state['results']['shown'] ?? [];
        $players = $state['players'];

        $seats = array_map(function (int $seatNo) use ($game, $players, $mySeat, $inHand, $shown) {
            $seat = $game->seats[$seatNo] ?? null;

            if ($seat === null) {
                return null;
            }

            $player = $players[$seatNo] ?? null;
            $isYou = $seatNo === $mySeat;
            $isShown = isset($shown[$seatNo]);
            $hasCards = $player !== null && !$player['folded'] && ($inHand || $isShown || $isYou);

            return [
                'seat'        => $seatNo,
                'username'    => $seat->user->username,
                'avatar_url'  => $seat->user->avatar_url,
                'stack'       => $seat->stack,
                'is_you'      => $isYou,
                'sitting_out' => $seat->sitting_out,
                'in_hand'     => $player !== null,
                'folded'      => $player['folded'] ?? false,
                'all_in'      => $player['all_in'] ?? false,
                'bet'         => $player['bet'] ?? 0,
                'cards'       => $hasCards ? ($isYou || $isShown ? $player['hole'] : [null, null]) : [],
                'shown_hand'  => $shown[$seatNo]['hand'] ?? null,
            ];
        }, range(0, $table->max_seats - 1));

        return [
            'table' => $table->summary(),
            'hand'  => [
                'number'       => $state['hand_no'],
                'stage'        => $state['stage'],
                'board'        => $state['board'],
                'pot'          => array_sum(array_column($players, 'committed')),
                'current_bet'  => $state['current_bet'] ?? 0,
                'dealer'       => $state['dealer'],
                'small_blind'  => $state['small_blind'] ?? null,
                'big_blind'    => $state['big_blind'] ?? null,
                'turn'         => $inHand ? $state['turn'] : null,
                'turn_ends_in' => $inHand ? max(0, $state['deadline'] - $now) : null,
                'turn_seconds' => PokerGame::TURN_SECONDS,
                'next_hand_in' => $state['next_hand_at'] !== null ? max(0, $state['next_hand_at'] - $now) : null,
                'results'      => $inHand ? null : ($state['results']['pots'] ?? null),
                'log'          => $state['log'],
            ],
            'seats'   => $seats,
            'you'     => $mySeat === null ? null : $this->yourView($game, $mySeat),
            'balance' => $user->refresh()->total_money,
        ];
    }

    private function yourView(PokerGame $game, int $seatNo): array
    {
        $state = $game->state;
        $seat = $game->seats[$seatNo];
        $yourTurn = $game->inHand() && $state['turn'] === $seatNo;
        $bet = $state['players'][$seatNo]['bet'] ?? 0;
        $toCall = $yourTurn ? max(0, $state['current_bet'] - $bet) : 0;
        $maxRaiseTo = $yourTurn ? $bet + $seat->stack : 0;

        return [
            'seat'         => $seatNo,
            'stack'        => $seat->stack,
            'sitting_out'  => $seat->sitting_out,
            'your_turn'    => $yourTurn,
            'to_call'      => min($toCall, $seat->stack),
            'can_check'    => $yourTurn && $toCall === 0,
            'can_raise'    => $yourTurn && $maxRaiseTo > $state['current_bet'],
            'min_raise_to' => $yourTurn ? min($state['current_bet'] + $state['min_raise'], $maxRaiseTo) : 0,
            'max_raise_to' => $maxRaiseTo,
            'max_stack'    => $game->table->maxBuyIn(),
            'can_rebuy'    => !$game->isLive($seatNo) && $seat->stack < $game->table->maxBuyIn(),
        ];
    }

    private function seatPlayer(PokerTable $table, User $user, int $buyIn, array $takenSeats): PokerSeat
    {
        abort_if(
            $buyIn < $table->minBuyIn() || $buyIn > $table->maxBuyIn(),
            422,
            'Buy-in must be between '.number_format($table->minBuyIn()).' and '.number_format($table->maxBuyIn()),
        );

        $freeSeats = array_diff(range(0, $table->max_seats - 1), $takenSeats);
        abort_if($freeSeats === [], 422, 'This table is full');

        $this->takeFromBalance($user, $buyIn);

        return PokerSeat::create([
            'poker_table_id' => $table->id,
            'user_id'        => $user->id,
            'seat'           => min($freeSeats),
            'stack'          => $buyIn,
            'last_seen_at'   => now(),
        ]);
    }

    private function takeFromBalance(User $user, int $amount): void
    {
        $locked = $user->locked();
        abort_if($locked->total_money < $amount, 422, 'Insufficient funds');
        $locked->decrement('total_money', $amount);
    }

    private function ensureNotSeated(User $user): void
    {
        abort_if(PokerSeat::query()->where('user_id', $user->id)->exists(), 422, 'You are already sitting at another table');
    }

    private function seatOf(PokerGame $game, User $user): ?int
    {
        foreach ($game->seats as $seatNo => $seat) {
            if ($seat->user_id === $user->id) {
                return $seatNo;
            }
        }

        return null;
    }

    private function requireSeat(PokerGame $game, User $user): int
    {
        return $this->seatOf($game, $user) ?? abort(422, 'You are not sitting at this table');
    }

    private function uniqueCode(): string
    {
        do {
            $code = implode(array_map(
                fn () => self::UNAMBIGUOUS_CODE_CHARACTERS[random_int(0, strlen(self::UNAMBIGUOUS_CODE_CHARACTERS) - 1)],
                range(1, 6),
            ));
        } while (PokerTable::query()->where('code', $code)->exists());

        return $code;
    }
}
