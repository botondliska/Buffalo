<?php

namespace App\Http\Controllers;

use App\Services\DropService;
use App\Services\GameService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function __construct(
        private readonly GameService $games,
        private readonly DropService $drops,
    ) {}

    public function stats(Request $request): JsonResponse
    {
        return response()->json($this->drops->state($request->user()));
    }

    public function sync(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'rolls' => 'required|integer|min:0',
            'money' => 'required|integer|min:0',
        ]);

        return response()->json($this->drops->sync($request->user(), $validated['rolls'], $validated['money']));
    }

    public function roulette(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'bet_amount' => 'required|integer|min:1',
            'bet_type'   => 'required|string|in:straight,color,parity,range,dozen,column',
            'bet_value'  => 'required',
        ]);

        $request->validate(['bet_value' => match ($validated['bet_type']) {
            'straight'        => 'integer|between:0,36',
            'dozen', 'column' => 'integer|between:1,3',
            'color'           => Rule::in(['red', 'black']),
            'parity'          => Rule::in(['even', 'odd']),
            'range'           => Rule::in(['low', 'high']),
        }]);

        return response()->json($this->games->spinRoulette(
            $request->user(),
            $validated['bet_amount'],
            $validated['bet_type'],
            $validated['bet_value'],
        ));
    }

    public function slots(Request $request): JsonResponse
    {
        $validated = $request->validate(['bet_amount' => 'required|integer|min:1']);

        return response()->json($this->games->spinSlots($request->user(), $validated['bet_amount']));
    }
}
