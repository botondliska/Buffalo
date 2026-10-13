<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class GamesTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::create(['username' => 'gambler', 'password' => 'secret', 'total_money' => 1_000_000]);
        Sanctum::actingAs($this->user);
    }

    public function test_roulette_pays_according_to_the_table_rules(): void
    {
        $red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
        $bets = [
            ['straight', '0', 35, fn ($n) => $n === 0],
            ['straight', '17', 35, fn ($n) => $n === 17],
            ['color', 'red', 1, fn ($n) => in_array($n, $red, true)],
            ['color', 'black', 1, fn ($n) => $n !== 0 && !in_array($n, $red, true)],
            ['parity', 'even', 1, fn ($n) => $n !== 0 && $n % 2 === 0],
            ['parity', 'odd', 1, fn ($n) => $n % 2 === 1],
            ['range', 'low', 1, fn ($n) => $n >= 1 && $n <= 18],
            ['range', 'high', 1, fn ($n) => $n >= 19],
            ['dozen', '2', 2, fn ($n) => $n >= 13 && $n <= 24],
            ['column', '3', 2, fn ($n) => $n !== 0 && $n % 3 === 0],
        ];

        $balance = $this->user->total_money;

        foreach (range(1, 30) as $_) {
            foreach ($bets as [$type, $value, $ratio, $wins]) {
                $spin = $this->postJson('/api/user/roulette/spin', ['bet_amount' => 10, 'bet_type' => $type, 'bet_value' => $value])
                    ->assertOk()->json();

                $won = $wins($spin['number']);
                $this->assertSame($won, $spin['won'], "{$type} {$value} on {$spin['number']}");
                $this->assertSame($won ? 10 * ($ratio + 1) : 0, $spin['payout']);
                $this->assertSame($spin['number'] === 0 ? 'green' : (in_array($spin['number'], $red, true) ? 'red' : 'black'), $spin['color']);

                $balance += $spin['payout'] - 10;
                $this->assertSame($balance, $spin['new_balance']);
            }
        }

        $this->postJson('/api/user/roulette/spin', ['bet_amount' => 10, 'bet_type' => 'color', 'bet_value' => 'blue'])->assertUnprocessable();
        $this->postJson('/api/user/roulette/spin', ['bet_amount' => 10, 'bet_type' => 'straight', 'bet_value' => '37'])->assertUnprocessable();
    }

    public function test_slots_pay_according_to_the_paytable(): void
    {
        $triples = ['7' => 100, 'BAR' => 40, 'BELL' => 25, 'STAR' => 15, 'CHERRY' => 10, 'LEMON' => 6];

        foreach (range(1, 300) as $_) {
            $spin = $this->postJson('/api/user/slots/spin', ['bet_amount' => 10])->assertOk()->json();
            $counts = array_count_values($spin['symbols']);
            arsort($counts);
            $top = (string) array_key_first($counts);

            [$ratio, $type] = match (true) {
                reset($counts) === 3                     => [$triples[$top], 'triple'],
                reset($counts) === 2 && $top === '7'     => [5, 'double-seven'],
                reset($counts) === 2                     => [2, 'double'],
                in_array('CHERRY', $spin['symbols'], true) => [1, 'single-cherry'],
                default                                  => [0, 'none'],
            };

            $this->assertSame($type, $spin['win_type'], implode(' ', $spin['symbols']));
            $this->assertSame($ratio ? 10 * ($ratio + 1) : 0, $spin['payout']);
        }
    }

    public function test_bets_cannot_exceed_the_balance(): void
    {
        $this->postJson('/api/user/slots/spin', ['bet_amount' => 2_000_000])->assertUnprocessable()->assertJson(['message' => 'Insufficient funds']);
        $this->postJson('/api/user/blackjack/deal', ['bet_amount' => 2_000_000])->assertUnprocessable()->assertJson(['message' => 'Insufficient funds']);
    }

    public function test_blackjack_rounds_settle_on_the_server(): void
    {
        foreach (range(1, 40) as $_) {
            $before = $this->user->refresh()->total_money;
            $round = $this->postJson('/api/user/blackjack/deal', ['bet_amount' => 100])->assertOk()->json();

            if ($round['status'] === 'playing') {
                $this->assertNull($round['dealer_hand'][1]);
                $this->getJson('/api/user/blackjack')->assertJsonPath('game.status', 'playing');
                $this->postJson('/api/user/blackjack/deal', ['bet_amount' => 100])->assertUnprocessable();

                if ($round['player_score'] < 12) {
                    $round = $this->postJson('/api/user/blackjack/hit')->assertOk()->json();
                }
                if ($round['status'] === 'playing') {
                    $round = $this->postJson('/api/user/blackjack/stand')->assertOk()->json();
                }
            }

            $expected = match ($round['outcome']) {
                'win', 'dealer_bust'     => 200,
                'blackjack'              => 250,
                'push', 'push_blackjack' => 100,
                default                  => 0,
            };
            $this->assertSame($expected, $round['payout']);
            $this->assertSame($before - 100 + $expected, $round['new_balance']);
            if (in_array($round['outcome'], ['dealer_bust', 'dealer_wins', 'win', 'push'], true)) {
                $this->assertGreaterThanOrEqual(17, $round['dealer_score']);
            }
        }

        $this->postJson('/api/user/blackjack/hit')->assertUnprocessable()->assertJson(['message' => 'No hand in progress']);
    }

    public function test_money_drops_are_capped_by_what_the_server_spawned(): void
    {
        $this->user->update(['total_money' => 0]);
        $stats = $this->getJson('/api/user/stats')->assertOk()->json();
        $this->assertCount(100, $stats['drops']);

        $this->postJson('/api/user/sync', ['rolls' => 0, 'money' => 1_000_000])->assertJson(['credited' => 0, 'money' => 0]);

        $spawned = 1000 * count(array_merge(...array_slice($stats['drops'], 0, 30)));
        $this->postJson('/api/user/sync', ['rolls' => 30, 'money' => $spawned])
            ->assertJson(['credited' => $spawned, 'money' => $spawned, 'totalTaps' => 30]);

        $this->postJson('/api/user/sync', ['rolls' => 30, 'money' => 999_999])->assertJson(['credited' => 0, 'totalTaps' => 30]);
        $this->postJson('/api/user/sync', ['rolls' => 1_000_000, 'money' => 0])->assertJson(['totalTaps' => 70]);
    }
}
