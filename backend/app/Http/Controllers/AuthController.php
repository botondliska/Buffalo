<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\GoogleTokenVerifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        return $this->tokenFor(User::create($request->validate([
            'username' => 'required|string|max:255|unique:users,username',
            'password' => 'required|string|min:4',
        ])));
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'username' => 'required|string',
            'password' => 'required|string',
        ]);

        $user = User::query()->firstWhere('username', $credentials['username']);
        abort_unless($user && Hash::check($credentials['password'], $user->password), 401, 'Invalid credentials');

        return $this->tokenFor($user);
    }

    public function config(GoogleTokenVerifier $google): JsonResponse
    {
        return response()->json(['google_client_id' => $google->clientId()]);
    }

    public function google(Request $request, GoogleTokenVerifier $google): JsonResponse
    {
        $profile = $google->verify($request->validate(['credential' => 'required|string'])['credential']);

        $user = User::query()->firstOrNew(['google_id' => $profile['sub']]);
        $user->username ??= $this->uniqueUsername($profile['name'] ?? Str::before($profile['email'] ?? '', '@'));
        $user->email = $profile['email'] ?? $user->email;
        $user->avatar_url = $profile['picture'] ?? $user->avatar_url;
        $user->save();

        return $this->tokenFor($user);
    }

    private function tokenFor(User $user): JsonResponse
    {
        return response()->json(['token' => $user->createToken('game-token')->plainTextToken]);
    }

    private function uniqueUsername(string $name): string
    {
        $base = Str::limit(Str::slug($name, '_'), 30, '') ?: 'outlaw';

        for ($username = $base; User::query()->where('username', $username)->exists();) {
            $username = $base.'_'.random_int(1000, 9999);
        }

        return $username;
    }
}
