<?php

namespace App\Http\Controllers;

use App\Services\BlackjackService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BlackjackController extends Controller
{
    public function __construct(private readonly BlackjackService $blackjack) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json(['game' => $this->blackjack->current($request->user())]);
    }

    public function deal(Request $request): JsonResponse
    {
        $validated = $request->validate(['bet_amount' => 'required|integer|min:1']);

        return response()->json($this->blackjack->deal($request->user(), $validated['bet_amount']));
    }

    public function hit(Request $request): JsonResponse
    {
        return response()->json($this->blackjack->hit($request->user()));
    }

    public function stand(Request $request): JsonResponse
    {
        return response()->json($this->blackjack->stand($request->user()));
    }
}
