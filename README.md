# Buffalo!

A Buffalo! egy szórakoztató clicker játék, ahol a játékosok az oldal kattintgatásával gyűjthetnek virtuális pénz, amellyel további mini-játékokat tudnak játszani az oldalon.

## Projekt Áttekintés

A Buffalo! egy modern webalkalmazás, amely egy **React TypeScript** frontend-ből és egy **Laravel PHP** backend-ből áll.

### Fő Funkciók

- **Screen-dragging játékmechanika**: Egyszerű, de addiktív mechanika, amellyel a játékos pénzt tud szerezni.
- **Véletlenszerű jutalmak**: Bizonyos eséllyel különböző jutalmak jelennek meg véletlen szereplők arcképeivel
- **Minijátékok**:
  - **Rulett**
  - **Slots 777**
  - **Blackjack**
  - **Texas Hold'em**: többjátékos póker lobbival és csatlakozási kóddal
- **Szerveroldali játéklogika**: minden nyeremény és pénzmozgás a szerveren dől el
- **Felhasználói statisztikák**: Információk az összes kattintásról és gyűjtött pénzről
- **Autentikáció**: Bejelentkezés és regisztráció Sanctum tokenekkel, opcionálisan Google fiókkal

## Technológiai Stack

### Frontend
- **React 19**, TypeScript, Vite

### Backend
- **Laravel 12**
- **SQLite**

## Telepítés & Futtatás

### Backend Telepítés
```bash
cd backend
composer setup
php artisan serve
```

### Frontend Telepítés
```bash
cd frontend
npm install
npm run dev
```

Nyisd meg a http://localhost:5173 címet, és lépj be a `testuser` / `password` fiókkal, vagy regisztrálj.

A Google bejelentkezés opcionális: állítsd be a `GOOGLE_CLIENT_ID` értéket (és ha a PHP-nak nincs CA tanúsítványcsomagja, a `GOOGLE_CA_BUNDLE` értéket) a `backend/.env` fájlban.

### Tesztek
```bash
cd backend
php artisan test
```
