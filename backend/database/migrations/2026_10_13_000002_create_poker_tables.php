<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('poker_tables', function (Blueprint $table) {
            $table->id();
            $table->string('code', 8)->unique();
            $table->string('name');
            $table->boolean('is_private')->default(false);
            $table->unsignedBigInteger('small_blind');
            $table->unsignedBigInteger('big_blind');
            $table->unsignedTinyInteger('max_seats')->default(6);
            $table->json('state')->nullable();
            $table->timestamps();
        });

        Schema::create('poker_seats', function (Blueprint $table) {
            $table->id();
            $table->foreignId('poker_table_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('seat');
            $table->unsignedBigInteger('stack');
            $table->boolean('sitting_out')->default(false);
            $table->unsignedTinyInteger('missed_turns')->default(0);
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamps();

            $table->unique(['poker_table_id', 'seat']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('poker_seats');
        Schema::dropIfExists('poker_tables');
    }
};
