<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->json('drop_queue')->nullable();
            $table->unsignedBigInteger('drop_budget')->default(0);
            $table->timestamp('rolls_synced_at')->nullable();
            $table->json('blackjack_state')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['drop_queue', 'drop_budget', 'rolls_synced_at', 'blackjack_state']);
        });
    }
};
