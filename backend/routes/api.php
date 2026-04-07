<?php

use App\Models\User;
use App\Http\Controllers\UserController;
use App\Http\Controllers\AuthController;
use Illuminate\Http\Request;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\DB;


Route::post('/login', [AuthController::class], 'login');
//Route::post('/login', function (Request $request) {
//    $user = User::where('username', $request->username)->first();
//
//    if (!$user || !Hash::check($request->password, $user->password)) {
//        return response()->json(['message' => 'Invalid credentials'], 401);
//    }
//
//    // Generate a new token for this player
//    $token = $user->createToken('game-token')->plainTextToken;
//
//    return response()->json(['token' => $token]);
//});

Route::post('/register', function (Request $request) {
    $request->validate([
        'username' => 'required|string|max:255|unique:users',
        'password' => 'required|string|min:4',
    ]);

    $user = User::create([
        'username' => $request->username,
        'password' => Hash::make($request->password),
    ]);

    $token = $user->createToken('game-token')->plainTextToken;

    return response()->json(['token' => $token]);
});

Route::middleware('auth:sanctum')->prefix('user')->group(function () {
    Route::get('/money', [UserController::class, 'getMoney']);
    Route::post('/click', [UserController::class, 'click']);
    Route::post('/money', [UserController::class, 'money']);
    Route::post('/roulette/spin', [UserController::class, 'rouletteSpin']);
    Route::post('/slots/spin', [UserController::class], 'slotsSpin');
});
