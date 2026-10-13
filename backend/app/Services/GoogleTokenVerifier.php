<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class GoogleTokenVerifier
{
    private const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
    private const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

    public function clientId(): ?string
    {
        return config('services.google.client_id') ?: null;
    }

    public function verify(string $idToken): array
    {
        $clientId = $this->clientId();
        abort_if($clientId === null, 503, 'Google sign-in is not configured');

        try {
            $response = Http::timeout(10)
                ->withOptions(['verify' => config('services.google.ca_bundle') ?: true])
                ->get(self::TOKENINFO_URL, ['id_token' => $idToken]);
        } catch (ConnectionException $exception) {
            report($exception);
            abort(401, 'Could not reach Google to verify the sign-in');
        }

        $claims = $response->json();

        abort_unless(
            $response->ok()
                && ($claims['aud'] ?? null) === $clientId
                && in_array($claims['iss'] ?? null, self::ISSUERS, true)
                && (int) ($claims['exp'] ?? 0) > time()
                && !empty($claims['sub']),
            401,
            'Invalid Google sign-in',
        );

        return [
            'sub'     => (string) $claims['sub'],
            'email'   => in_array($claims['email_verified'] ?? null, [true, 'true'], true) ? ($claims['email'] ?? null) : null,
            'name'    => $claims['name'] ?? $claims['given_name'] ?? null,
            'picture' => $claims['picture'] ?? null,
        ];
    }
}
