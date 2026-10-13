<?php

namespace Tests\Feature;

use App\Models\PokerSeat;
use App\Models\PokerTable;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PokerTest extends TestCase
{
    use RefreshDatabase;

    private const START_MONEY = 10_000;

    private array $players = [];

    private function player(string $name): User
    {
        return $this->players[] = User::create(['username' => $name, 'password' => 'secret', 'total_money' => self::START_MONEY]);
    }

    private function as(User $user): static
    {
        Sanctum::actingAs($user);

        return $this;
    }

    private function poll(User $user, string $code): TestResponse
    {
        return $this->as($user)->getJson("/api/user/poker/tables/{$code}")->assertOk();
    }

    private function act(User $user, string $code, string $action, ?int $amount = null): TestResponse
    {
        return $this->as($user)->postJson("/api/user/poker/tables/{$code}/action", array_filter(['action' => $action, 'amount' => $amount]));
    }

    private function tableWith(array $buyIns): string
    {
        $users = array_map(fn ($index) => $this->player("player{$index}"), array_keys($buyIns));

        $code = $this->as($users[0])->postJson('/api/user/poker/tables', [
            'small_blind' => 5,
            'buy_in'      => $buyIns[0],
        ])->assertOk()->json('table.code');

        foreach (array_slice($users, 1, null, true) as $index => $user) {
            $this->as($user)->postJson("/api/user/poker/tables/{$code}/join", ['buy_in' => $buyIns[$index]])->assertOk();
        }

        return $code;
    }

    private function startHand(string $code): array
    {
        $this->travel(4)->seconds();

        return $this->poll($this->players[0], $code)->assertJsonPath('hand.stage', 'preflop')->json();
    }

    private function rig(string $code, array $holes, string $board): void
    {
        $table = PokerTable::query()->where('code', $code)->firstOrFail();
        $state = $table->state;

        foreach ($holes as $seat => $cards) {
            $state['players'][$seat]['hole'] = $this->cards($cards);
        }
        $state['deck'] = array_reverse($this->cards($board));

        $table->update(['state' => $state]);
    }

    private function cards(string $spec): array
    {
        $suits = ['S' => 'spades', 'H' => 'hearts', 'D' => 'diamonds', 'C' => 'clubs'];

        return array_map(
            fn (string $card) => ['suit' => $suits[substr($card, -1)], 'value' => substr($card, 0, -1)],
            explode(' ', $spec),
        );
    }

    private function seatOf(User $user): int
    {
        return PokerSeat::query()->where('user_id', $user->id)->value('seat');
    }

    private function stackOf(User $user): int
    {
        return PokerSeat::query()->where('user_id', $user->id)->value('stack');
    }

    private function userAtSeat(int $seat): User
    {
        return User::findOrFail(PokerSeat::query()->where('seat', $seat)->value('user_id'));
    }

    private function assertChipsConserved(): void
    {
        $total = 0;
        foreach ($this->players as $player) {
            $total += $player->fresh()->total_money + (PokerSeat::query()->where('user_id', $player->id)->value('stack') ?? 0);
        }

        foreach (PokerTable::all() as $table) {
            if (in_array($table->state['stage'] ?? null, ['preflop', 'flop', 'turn', 'river'], true)) {
                $total += array_sum(array_column($table->state['players'], 'committed'));
            }
        }

        $this->assertSame(self::START_MONEY * count($this->players), $total, 'Chips were created or destroyed');
    }

    public function test_buy_in_comes_out_of_the_balance_and_the_lobby_lists_public_tables(): void
    {
        $code = $this->tableWith([500, 300]);

        $this->assertSame(self::START_MONEY - 500, $this->players[0]->fresh()->total_money);
        $this->assertSame(self::START_MONEY - 300, $this->players[1]->fresh()->total_money);

        $lobby = $this->as($this->player('watcher'))->getJson('/api/user/poker/tables')->assertOk();
        $lobby->assertJsonPath('tables.0.code', $code)->assertJsonPath('tables.0.players', 2);

        $this->assertChipsConserved();
    }

    public function test_private_tables_are_hidden_but_joinable_by_code(): void
    {
        $host = $this->player('host');
        $code = $this->as($host)->postJson('/api/user/poker/tables', [
            'small_blind' => 5, 'buy_in' => 200, 'is_private' => true,
        ])->json('table.code');

        $guest = $this->player('guest');
        $this->as($guest)->getJson('/api/user/poker/tables')->assertJsonCount(0, 'tables');
        $this->as($guest)->postJson("/api/user/poker/tables/{$code}/join", ['buy_in' => 200])->assertOk()
            ->assertJsonPath('you.seat', 1);
    }

    public function test_buy_in_limits_and_one_table_per_player(): void
    {
        $code = $this->tableWith([200]);
        $other = $this->player('other');

        $this->as($other)->postJson("/api/user/poker/tables/{$code}/join", ['buy_in' => 100])->assertUnprocessable();
        $this->as($other)->postJson("/api/user/poker/tables/{$code}/join", ['buy_in' => 1001])->assertUnprocessable();

        $this->as($this->players[0])->postJson('/api/user/poker/tables', ['small_blind' => 5, 'buy_in' => 200])
            ->assertUnprocessable()->assertJson(['message' => 'You are already sitting at another table']);
    }

    public function test_heads_up_hand_posts_blinds_and_enforces_turn_order(): void
    {
        $code = $this->tableWith([500, 500]);
        $hand = $this->startHand($code);

        $dealer = $hand['hand']['dealer'];
        $this->assertSame($dealer, $hand['hand']['small_blind']);
        $this->assertSame($dealer, $hand['hand']['turn']);
        $this->assertSame(15, $hand['hand']['pot']);

        $first = $this->userAtSeat($dealer);
        $second = $this->userAtSeat($hand['hand']['big_blind']);

        $this->act($second, $code, 'check')->assertUnprocessable()->assertJson(['message' => 'It is not your turn']);
        $this->act($first, $code, 'check')->assertUnprocessable();
        $this->act($first, $code, 'raise', 15)->assertUnprocessable()->assertJson(['message' => 'The minimum raise is to 20']);

        $view = $this->poll($first, $code)->json();
        $this->assertNotNull($view['seats'][$dealer]['cards'][0]);
        $this->assertNull($view['seats'][$hand['hand']['big_blind']]['cards'][0]);
        $this->assertTrue($view['you']['your_turn']);
        $this->assertSame(5, $view['you']['to_call']);
    }

    public function test_hand_plays_to_showdown_and_the_best_hand_wins(): void
    {
        $code = $this->tableWith([500, 500]);
        $hand = $this->startHand($code);
        $dealer = $hand['hand']['dealer'];
        $bigBlind = $hand['hand']['big_blind'];

        $this->rig($code, [$dealer => 'AS AH', $bigBlind => 'KS KH'], '2C 7D 9S JC 3H');
        $sb = $this->userAtSeat($dealer);
        $bb = $this->userAtSeat($bigBlind);

        $this->act($sb, $code, 'call')->assertOk();
        $this->act($bb, $code, 'check')->assertOk()->assertJsonPath('hand.stage', 'flop');

        $this->act($bb, $code, 'raise', 50)->assertOk();
        $this->act($sb, $code, 'call')->assertOk()->assertJsonPath('hand.stage', 'turn');
        $this->act($bb, $code, 'check');
        $this->act($sb, $code, 'check')->assertJsonPath('hand.stage', 'river');
        $this->act($bb, $code, 'check');
        $view = $this->act($sb, $code, 'check')->assertOk()->json();

        $this->assertSame('showdown', $view['hand']['stage']);
        $this->assertSame([$dealer], $view['hand']['results'][0]['winners']);
        $this->assertSame(120, $view['hand']['results'][0]['amount']);
        $this->assertSame('Pair', $view['hand']['results'][0]['hand']);
        $this->assertSame('K', $view['seats'][$bigBlind]['cards'][0]['value']);

        $this->assertSame(560, $this->stackOf($sb));
        $this->assertSame(440, $this->stackOf($bb));
        $this->assertChipsConserved();

        $this->travel(7)->seconds();
        $next = $this->poll($sb, $code)->json();
        $this->assertSame('preflop', $next['hand']['stage']);
        $this->assertSame($bigBlind, $next['hand']['dealer']);
    }

    public function test_everyone_folding_awards_the_pot_without_showdown(): void
    {
        $code = $this->tableWith([500, 500, 500]);
        $hand = $this->startHand($code);

        $turn = $hand['hand']['turn'];
        $this->act($this->userAtSeat($turn), $code, 'fold')->assertOk();

        $turn = $this->poll($this->players[0], $code)->json('hand.turn');
        $view = $this->act($this->userAtSeat($turn), $code, 'fold')->assertOk()->json();

        $this->assertSame('showdown', $view['hand']['stage']);
        $this->assertSame([$hand['hand']['big_blind']], $view['hand']['results'][0]['winners']);
        $this->assertSame(505, $this->stackOf($this->userAtSeat($hand['hand']['big_blind'])));
        $this->assertChipsConserved();
    }

    public function test_all_ins_create_side_pots(): void
    {
        $code = $this->tableWith([200, 500, 500]);
        $short = $this->players[0];
        $hand = $this->startHand($code);

        $this->rig($code, [
            $this->seatOf($short)             => 'AS AH',
            $this->seatOf($this->players[1]) => 'KS KH',
            $this->seatOf($this->players[2]) => 'QS QH',
        ], '2C 7D 9S JC 3H');

        for ($i = 0; $i < 3; $i++) {
            $turn = $this->poll($short, $code)->json('hand.turn');
            $this->act($this->userAtSeat($turn), $code, 'all_in')->assertOk();
        }

        $view = $this->poll($short, $code)->json();
        $this->assertSame('showdown', $view['hand']['stage']);
        $this->assertCount(5, $view['hand']['board']);

        [$main, $side] = $view['hand']['results'];
        $this->assertSame(600, $main['amount']);
        $this->assertSame([$this->seatOf($short)], $main['winners']);
        $this->assertSame(600, $side['amount']);
        $this->assertSame([$this->seatOf($this->players[1])], $side['winners']);

        $this->assertSame(600, $this->stackOf($short));
        $this->assertSame(600, $this->stackOf($this->players[1]));
        $this->assertSame(0, $this->stackOf($this->players[2]));
        $this->assertChipsConserved();
    }

    public function test_split_pots_share_the_chips(): void
    {
        $code = $this->tableWith([500, 500]);
        $hand = $this->startHand($code);
        $dealer = $hand['hand']['dealer'];
        $bigBlind = $hand['hand']['big_blind'];

        $this->rig($code, [$dealer => '2C 3D', $bigBlind => '4C 5D'], 'AS KH QD JC 10S');

        $this->act($this->userAtSeat($dealer), $code, 'call');
        for ($i = 0; $i < 7; $i++) {
            $turn = $this->poll($this->players[0], $code)->json('hand.turn');
            if ($turn === null) {
                break;
            }
            $this->act($this->userAtSeat($turn), $code, 'check')->assertOk();
        }

        $this->assertSame(500, $this->stackOf($this->players[0]));
        $this->assertSame(500, $this->stackOf($this->players[1]));
        $this->assertChipsConserved();
    }

    public function test_timeouts_check_or_fold_and_then_sit_the_player_out(): void
    {
        $code = $this->tableWith([500, 500]);
        $hand = $this->startHand($code);
        $slow = $this->userAtSeat($hand['hand']['turn']);
        $other = $slow->is($this->players[0]) ? $this->players[1] : $this->players[0];

        $this->travel(31)->seconds();
        $view = $this->poll($other, $code)->json();
        $this->assertSame('showdown', $view['hand']['stage']);
        $this->assertStringContainsString('ran out of time', implode("
", $view['hand']['log']));
        $this->assertFalse(PokerSeat::query()->where('user_id', $slow->id)->value('sitting_out'));

        $this->travel(7)->seconds();
        $this->assertSame($this->seatOf($other), $this->poll($other, $code)->json('hand.turn'));
        $this->act($other, $code, 'call')->assertOk();

        $this->travel(31)->seconds();
        $view = $this->poll($other, $code)->json();
        $this->assertSame('flop', $view['hand']['stage']);
        $this->assertFalse($view['seats'][$this->seatOf($slow)]['folded']);

        $this->assertTrue(PokerSeat::query()->where('user_id', $slow->id)->value('sitting_out'));
        $this->as($slow)->postJson("/api/user/poker/tables/{$code}/sit-in")->assertOk()->assertJsonPath('you.sitting_out', false);
        $this->assertChipsConserved();
    }

    public function test_leaving_mid_hand_folds_and_cashes_out(): void
    {
        $code = $this->tableWith([500, 400]);
        $hand = $this->startHand($code);
        $leaver = $this->players[1];
        $stayer = $this->players[0];

        $this->as($leaver)->postJson("/api/user/poker/tables/{$code}/leave")->assertOk()->assertJsonPath('my_table', null);

        $leaverBlind = $this->seatOf($stayer) === $hand['hand']['big_blind'] ? 5 : 10;
        $this->assertSame(self::START_MONEY - $leaverBlind, $leaver->fresh()->total_money);
        $this->assertSame(500 + $leaverBlind, $this->stackOf($stayer));

        $view = $this->poll($stayer, $code)->json();
        $this->assertSame('showdown', $view['hand']['stage']);
        $this->assertChipsConserved();

        $this->as($stayer)->postJson("/api/user/poker/tables/{$code}/leave")->assertOk();
        $this->assertSame(0, PokerTable::query()->count());
        $this->assertSame(self::START_MONEY + $leaverBlind, $stayer->fresh()->total_money);
    }

    public function test_players_who_close_the_game_are_cashed_out(): void
    {
        $code = $this->tableWith([500, 500, 500]);
        $gone = $this->players[2];

        for ($i = 0; $i < 6; $i++) {
            $this->travel(10)->seconds();
            $this->poll($this->players[0], $code);
            $this->poll($this->players[1], $code);
            $turn = $this->poll($this->players[0], $code)->json('hand.turn');
            if ($turn !== null && $turn !== $this->seatOf($gone)) {
                $this->act($this->userAtSeat($turn), $code, 'fold');
            }
        }
        $this->travel(40)->seconds();
        $this->poll($this->players[0], $code);
        $this->poll($this->players[1], $code);

        $this->assertNull(PokerSeat::query()->where('user_id', $gone->id)->first());
        $this->assertChipsConserved();
    }

    public function test_the_lobby_closes_tables_everyone_abandoned(): void
    {
        $code = $this->tableWith([500, 500]);
        $this->startHand($code);

        $this->travel(120)->seconds();
        $lobby = $this->as($this->player('browser'))->getJson('/api/user/poker/tables')->assertOk();

        $lobby->assertJsonCount(0, 'tables');
        $this->assertSame(0, PokerTable::query()->count());
        $this->assertSame(0, PokerSeat::query()->count());
        $this->assertChipsConserved();
    }

    public function test_rebuy_between_hands(): void
    {
        $code = $this->tableWith([200]);

        $this->as($this->players[0])->postJson("/api/user/poker/tables/{$code}/rebuy", ['amount' => 300])
            ->assertOk()->assertJsonPath('you.stack', 500);
        $this->as($this->players[0])->postJson("/api/user/poker/tables/{$code}/rebuy", ['amount' => 600])
            ->assertUnprocessable();

        $this->assertChipsConserved();
    }
}
