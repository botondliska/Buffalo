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
- **Felhasználói statisztikák**: Információk az összes kattintásról és gyűjtött pénzről
- **Autentikáció**: Biztonságos bejelentkezés és regisztráció Sanctum tokenekkel

## Technológiai Stack

### Frontend
- **React 18+**

### Backend
- **Laravel 11**
- **SQLite**

## Telepítés & Futtatás

### Backend Telepítés
```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
php artisan migrate
php artisan db:seed
php artisan serve
```

### Frontend Telepítés
```bash
cd frontend
npm install
npm run dev
```
