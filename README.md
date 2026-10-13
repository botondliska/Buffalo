# Buffalo

Buffalo! is a casual clicker game, where you have to click the screen and collect the rewards in order to exchange those rewards into real life, FAKE currency used by team Buffalo in an event called "Budaörsi Napok"

## Run locally

```bash
cd backend
composer setup
php artisan serve
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and log in as `testuser` / `password`, or register.

Google sign-in is optional: set `GOOGLE_CLIENT_ID` (and `GOOGLE_CA_BUNDLE` if PHP has no CA bundle) in `backend/.env`.

Tests: `cd backend && php artisan test`
