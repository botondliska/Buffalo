<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\BlackjackController;
use App\Http\Controllers\PokerController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

Route::controller(AuthController::class)->group(function () {
    Route::post('/login', 'login');
    Route::post('/register', 'register');
    Route::get('/auth/config', 'config');
    Route::post('/auth/google', 'google');
});

Route::middleware('auth:sanctum')->prefix('user')->group(function () {
    Route::controller(UserController::class)->group(function () {
        Route::get('/stats', 'stats');
        Route::post('/sync', 'sync');
        Route::post('/roulette/spin', 'roulette');
        Route::post('/slots/spin', 'slots');
    });

    Route::controller(BlackjackController::class)->prefix('blackjack')->group(function () {
        Route::get('/', 'show');
        Route::post('/deal', 'deal');
        Route::post('/hit', 'hit');
        Route::post('/stand', 'stand');
    });

    Route::controller(PokerController::class)->prefix('poker/tables')->group(function () {
        Route::get('/', 'lobby');
        Route::post('/', 'create');
        Route::get('/{code}', 'show');
        Route::post('/{code}/join', 'join');
        Route::post('/{code}/action', 'act');
        Route::post('/{code}/rebuy', 'rebuy');
        Route::post('/{code}/sit-in', 'sitIn');
        Route::post('/{code}/leave', 'leave');
    });
});
