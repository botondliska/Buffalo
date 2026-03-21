import { Routes } from '@angular/router';
import { LoginComponent } from './components/login/login';
import { GameComponent } from './components/game/game';

export const routes: Routes = [
  { path: '', component: LoginComponent },
  { path: 'game', component: GameComponent }
];