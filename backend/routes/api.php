<?php

use App\Http\Controllers\UserController;
use App\Http\Controllers\AuthController;
use Illuminate\Support\Facades\Route;


Route::post('/login', [AuthController::class, 'login']);
Route::post('/register', [AuthController::class, 'register']);

Route::middleware('auth:sanctum')->prefix('user')->group(function () {
    Route::get('/money', [UserController::class, 'getMoney']);
    Route::post('/click', [UserController::class, 'click']);
    Route::post('/money', [UserController::class, 'money']);
    Route::post('/roulette/spin', [UserController::class, 'rouletteSpin']);
    Route::post('/slots/spin', [UserController::class, 'slotsSpin']);
    Route::post('/blackjack/finish', [UserController::class, 'blackjackFinish']);
});
