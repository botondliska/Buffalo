<?php

namespace App\Http\Controllers;

use App\Services\Poker\PokerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PokerController extends Controller
{
    public function __construct(private readonly PokerService $poker) {}

    public function lobby(Request $request): JsonResponse
    {
        return response()->json($this->poker->lobby($request->user()));
    }

    public function create(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name'        => 'nullable|string|max:40',
            'small_blind' => ['required', 'integer', Rule::in(PokerService::SMALL_BLINDS)],
            'is_private'  => 'boolean',
            'buy_in'      => 'required|integer|min:1',
        ]);

        return response()->json($this->poker->create(
            $request->user(),
            trim($validated['name'] ?? ''),
            $validated['small_blind'],
            $validated['is_private'] ?? false,
            $validated['buy_in'],
        ));
    }

    public function show(Request $request, string $code): JsonResponse
    {
        return response()->json($this->poker->show($request->user(), $code));
    }

    public function join(Request $request, string $code): JsonResponse
    {
        $buyIn = $request->validate(['buy_in' => 'required|integer|min:1'])['buy_in'];

        return response()->json($this->poker->join($request->user(), $code, $buyIn));
    }

    public function act(Request $request, string $code): JsonResponse
    {
        $validated = $request->validate([
            'action' => 'required|string|in:fold,check,call,raise,all_in',
            'amount' => 'nullable|integer|min:1',
        ]);

        return response()->json($this->poker->act($request->user(), $code, $validated['action'], $validated['amount'] ?? null));
    }

    public function rebuy(Request $request, string $code): JsonResponse
    {
        $amount = $request->validate(['amount' => 'required|integer|min:1'])['amount'];

        return response()->json($this->poker->rebuy($request->user(), $code, $amount));
    }

    public function sitIn(Request $request, string $code): JsonResponse
    {
        return response()->json($this->poker->sitIn($request->user(), $code));
    }

    public function leave(Request $request, string $code): JsonResponse
    {
        return response()->json($this->poker->leave($request->user(), $code));
    }
}
