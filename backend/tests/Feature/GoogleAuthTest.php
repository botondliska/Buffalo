<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleAuthTest extends TestCase
{
    use RefreshDatabase;

    private const CLIENT_ID = 'test-client.apps.googleusercontent.com';

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.google.client_id' => self::CLIENT_ID]);
    }

    private function fakeGoogle(array $claims = [], int $status = 200): void
    {
        Http::swap(new Factory());

        Http::fake([
            'oauth2.googleapis.com/*' => Http::response(array_merge([
                'iss'            => 'https://accounts.google.com',
                'aud'            => self::CLIENT_ID,
                'sub'            => '1234567890',
                'email'          => 'jesse.james@example.com',
                'email_verified' => 'true',
                'name'           => 'Jesse James',
                'picture'        => 'https://example.com/avatar.png',
                'exp'            => (string) (time() + 3600),
            ], $claims), $status),
        ]);
    }

    public function test_config_exposes_the_client_id(): void
    {
        $this->getJson('/api/auth/config')->assertOk()->assertJson(['google_client_id' => self::CLIENT_ID]);
    }

    public function test_first_sign_in_creates_and_stores_the_player(): void
    {
        $this->fakeGoogle();

        $token = $this->postJson('/api/auth/google', ['credential' => 'id-token'])
            ->assertOk()
            ->json('token');

        $user = User::query()->where('google_id', '1234567890')->firstOrFail();
        $this->assertSame('jesse_james', $user->username);
        $this->assertSame('jesse.james@example.com', $user->email);
        $this->assertSame('https://example.com/avatar.png', $user->avatar_url);
        $this->assertNull($user->password);

        $this->withToken($token)->getJson('/api/user/stats')->assertOk()->assertJson(['totalTaps' => 0, 'money' => 0]);
    }

    public function test_returning_player_gets_the_same_account_and_progress(): void
    {
        $this->fakeGoogle();
        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertOk();
        User::query()->where('google_id', '1234567890')->update(['total_money' => 5000]);

        $this->fakeGoogle(['picture' => 'https://example.com/new.png']);
        $token = $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertOk()->json('token');

        $this->assertSame(1, User::query()->count());
        $this->assertSame('https://example.com/new.png', User::query()->first()->avatar_url);
        $this->withToken($token)->getJson('/api/user/stats')->assertJson(['money' => 5000]);
    }

    public function test_username_collisions_get_a_suffix(): void
    {
        User::create(['username' => 'jesse_james', 'password' => 'secret']);
        $this->fakeGoogle();

        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertOk();

        $this->assertMatchesRegularExpression('/^jesse_james_\d{4}$/', User::query()->where('google_id', '1234567890')->value('username'));
    }

    public function test_tokens_for_another_app_are_rejected(): void
    {
        $this->fakeGoogle(['aud' => 'someone-else.apps.googleusercontent.com']);

        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertUnauthorized();
        $this->assertSame(0, User::query()->count());
    }

    public function test_expired_or_invalid_tokens_are_rejected(): void
    {
        $this->fakeGoogle(['exp' => (string) (time() - 10)]);
        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertUnauthorized();

        $this->fakeGoogle(['error' => 'invalid_token'], 400);
        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertUnauthorized();
    }

    public function test_google_players_cannot_log_in_with_a_password(): void
    {
        $this->fakeGoogle();
        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertOk();

        $this->postJson('/api/login', ['username' => 'jesse_james', 'password' => ''])->assertUnprocessable();
        $this->postJson('/api/login', ['username' => 'jesse_james', 'password' => 'anything'])->assertUnauthorized();
    }

    public function test_returns_503_when_not_configured(): void
    {
        config(['services.google.client_id' => null]);

        $this->getJson('/api/auth/config')->assertJson(['google_client_id' => null]);
        $this->postJson('/api/auth/google', ['credential' => 'id-token'])->assertStatus(503);
    }
}
