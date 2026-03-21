import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './login.html',
  styleUrls: ['./login.scss']
})
export class LoginComponent {
  formData = { username: '', password: '' };
  isLoginMode = true;
  private http = inject(HttpClient);
  private router = inject(Router);

  toggleMode() {
    this.isLoginMode = !this.isLoginMode;
  }

  onSubmit() {
    const url = this.isLoginMode 
      ? 'http://localhost:8000/api/login' 
      : 'http://localhost:8000/api/register';

    this.http.post(url, this.formData)
      .subscribe({
        next: (response: any) => {
          localStorage.setItem('token', response.token);
          this.router.navigate(['/game']);
        },
        error: (err) => {
          if (this.isLoginMode) {
             alert('Identity unknown, Outlaw! Check your spurs.');
          } else {
             alert('Failed to register. Maybe the name/email is taken or invalid.');
          }
        }
      });
  }
}