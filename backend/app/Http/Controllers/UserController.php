<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Exceptions\HttpResponseException;
use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

class UserController extends Controller
{
    public function getMoney(Request $request)
    {
        $user = $request->user();

        return response()->json([
            'totalTaps' => $user->lifetime_clicks,
            'money' => $user->total_money,
        ]);
    }

    public function click(Request $request)
    {
        $request->validate([
            'count' => 'required|integer|min:1|max:100' // Max 100 per sync cycle to prevent extreme abuse
        ]);

        $user = $request->user();
        $user->increment('lifetime_clicks', $request->count);

        return response()->json(['success' => true]);
    }

    public function money(Request $request)
    {
        $request->validate([
            'amount' => 'required|integer|min:1|max:100000',
        ]);

        $user = $request->user();
        $user->increment('total_money', $request->amount);

        return response()->json([
            'success' => true,
            'money' => $user->fresh()->total_money,
        ]);
    }

    public function rouletteSpin(Request $request)
    {
        $data = $request->validate([
            'bet_amount' => 'required|integer|min:1|max:1000000',
            'bet_type' => 'required|string|in:straight,color,parity,range,dozen,column',
            'bet_value' => 'required',
        ]);

        $betAmount = (int) $data['bet_amount'];
        $betType = $data['bet_type'];
        $betValue = $data['bet_value'];

        $redNumbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
        $blackNumbers = [2, 4, 6, 8, 10, 11, 13, 15, 17, 20, 22, 24, 26, 28, 29, 31, 33, 35];

        $isWin = false;
        $payoutRatio = 0;

        $number = random_int(0, 36);
        $color = in_array($number, $redNumbers, true)
            ? 'red'
            : (in_array($number, $blackNumbers, true) ? 'black' : 'green');

        if ($betType === 'straight') {
            if (!is_numeric($betValue)) {
                return response()->json(['message' => 'Straight bet requires a number between 0 and 36'], 422);
            }

            $chosen = (int) $betValue;
            if ($chosen < 0 || $chosen > 36) {
                return response()->json(['message' => 'Straight bet requires a number between 0 and 36'], 422);
            }

            $isWin = $number === $chosen;
            $payoutRatio = 35;
        }

        if ($betType === 'color') {
            if (!in_array($betValue, ['red', 'black'], true)) {
                return response()->json(['message' => 'Color bet must be red or black'], 422);
            }

            $isWin = $number !== 0 && $color === $betValue;
            $payoutRatio = 1;
        }

        if ($betType === 'parity') {
            if (!in_array($betValue, ['even', 'odd'], true)) {
                return response()->json(['message' => 'Parity bet must be even or odd'], 422);
            }

            $isWin = $number !== 0 && (($betValue === 'even' && $number % 2 === 0) || ($betValue === 'odd' && $number % 2 !== 0));
            $payoutRatio = 1;
        }

        if ($betType === 'range') {
            if (!in_array($betValue, ['low', 'high'], true)) {
                return response()->json(['message' => 'Range bet must be low or high'], 422);
            }

            $isWin = ($betValue === 'low' && $number >= 1 && $number <= 18)
                || ($betValue === 'high' && $number >= 19 && $number <= 36);
            $payoutRatio = 1;
        }

        if ($betType === 'dozen') {
            if (!is_numeric($betValue)) {
                return response()->json(['message' => 'Dozen bet must be 1, 2, or 3'], 422);
            }

            $dozen = (int) $betValue;
            if (!in_array($dozen, [1, 2, 3], true)) {
                return response()->json(['message' => 'Dozen bet must be 1, 2, or 3'], 422);
            }

            $isWin = ($dozen === 1 && $number >= 1 && $number <= 12)
                || ($dozen === 2 && $number >= 13 && $number <= 24)
                || ($dozen === 3 && $number >= 25 && $number <= 36);
            $payoutRatio = 2;
        }

        if ($betType === 'column') {
            if (!is_numeric($betValue)) {
                return response()->json(['message' => 'Column bet must be 1, 2, or 3'], 422);
            }

            $column = (int) $betValue;
            if (!in_array($column, [1, 2, 3], true)) {
                return response()->json(['message' => 'Column bet must be 1, 2, or 3'], 422);
            }

            $isWin = $number !== 0 && (($number - $column) % 3 === 0);
            $payoutRatio = 2;
        }

        $payout = $isWin ? $betAmount * ($payoutRatio + 1) : 0;

        $newBalance = DB::transaction(function () use ($request, $betAmount, $payout) {
            $user = User::where('id', $request->user()->id)->lockForUpdate()->firstOrFail();

            if ($user->total_money < $betAmount) {
                throw new HttpResponseException(response()->json(['message' => 'Insufficient funds'], 422));
            }

            $user->decrement('total_money', $betAmount);

            if ($payout > 0) {
                $user->increment('total_money', $payout);
            }

            return $user->fresh()->total_money;
        });

        return response()->json([
            'number' => $number,
            'color' => $color,
            'won' => $isWin,
            'bet_amount' => $betAmount,
            'bet_type' => $betType,
            'bet_value' => $betValue,
            'payout_ratio' => $payoutRatio,
            'payout' => $payout,
            'new_balance' => $newBalance,
        ]);
    }

    public function slotsSpin(Request $request)
    {
        $data = $request->validate([
            'bet_amount' => 'required|integer|min:1|max:1000000',
        ]);

        $betAmount = (int) $data['bet_amount'];

        $reel = ['7', 'BAR', 'BELL', 'STAR', 'CHERRY', 'LEMON', 'BAR', 'CHERRY', 'LEMON', 'BELL'];
        $symbols = [
            $reel[random_int(0, count($reel) - 1)],
            $reel[random_int(0, count($reel) - 1)],
            $reel[random_int(0, count($reel) - 1)],
        ];

        $counts = array_count_values($symbols);
        $maxCount = max($counts);
        $dominantSymbol = array_search($maxCount, $counts, true);

        $payoutRatio = 0;
        $winType = 'none';

        if ($maxCount === 3) {
            $tripleRatios = [
                '7' => 100,
                'BAR' => 40,
                'BELL' => 25,
                'STAR' => 15,
                'CHERRY' => 10,
                'LEMON' => 6,
            ];
            $payoutRatio = $tripleRatios[$dominantSymbol] ?? 0;
            $winType = 'triple';
        } elseif ($maxCount === 2 && $dominantSymbol === '7') {
            $payoutRatio = 5;
            $winType = 'double-seven';
        } elseif ($maxCount === 2) {
            $payoutRatio = 2;
            $winType = 'double';
        } elseif (in_array('CHERRY', $symbols, true)) {
            $payoutRatio = 1;
            $winType = 'single-cherry';
        }

        $won = $payoutRatio > 0;
        $payout = $won ? $betAmount * ($payoutRatio + 1) : 0;

        $newBalance = DB::transaction(function () use ($request, $betAmount, $payout) {
            $user = User::where('id', $request->user()->id)->lockForUpdate()->firstOrFail();

            if ($user->total_money < $betAmount) {
                throw new HttpResponseException(response()->json(['message' => 'Insufficient funds'], 422));
            }

            $user->decrement('total_money', $betAmount);

            if ($payout > 0) {
                $user->increment('total_money', $payout);
            }

            return $user->fresh()->total_money;
        });

        return response()->json([
            'symbols' => $symbols,
            'won' => $won,
            'win_type' => $winType,
            'bet_amount' => $betAmount,
            'payout_ratio' => $payoutRatio,
            'payout' => $payout,
            'new_balance' => $newBalance,
        ]);
    }

    public function blackjackFinish(Request $request)
    {
        $data = $request->validate([
            'bet_amount' => 'required|integer|min:1|max:1000000',
            'payout' => 'required|integer|min:0|max:10000000',
        ]);

        $betAmount = (int) $data['bet_amount'];
        $payout = (int) $data['payout'];

        $user = $request->user();

        if ($user->total_money < $betAmount) {
            return response()->json(['error' => 'Insufficient funds'], 400);
        }

        $newBalance = \Illuminate\Support\Facades\DB::transaction(function () use ($user, $betAmount, $payout) {
            $user->decrement('total_money', $betAmount);
            $user->increment('total_money', $payout);
            return $user->fresh()->total_money;
        });

        return response()->json([
            'bet_amount' => $betAmount,
            'payout' => $payout,
            'new_balance' => $newBalance,
        ]);
    }
}
