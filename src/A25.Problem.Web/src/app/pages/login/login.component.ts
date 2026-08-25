import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <div class="login-page">
      <div class="login-card">
        <div class="logo">A25</div>
        <h1>Hệ thống sự cố giao ban</h1>
        <div class="sub">Chuỗi khách sạn A25 — 100 chi nhánh</div>

        <form (ngSubmit)="submit()">
          <div class="field">
            <label>Tên đăng nhập</label>
            <input type="text" name="username" [(ngModel)]="username" placeholder="vd: admin" autocomplete="username" required>
          </div>
          <div class="field">
            <label>Mật khẩu</label>
            <input type="password" name="password" [(ngModel)]="password" placeholder="••••••••" autocomplete="current-password" required>
          </div>
          @if (error()) { <div class="error-box">{{ error() }}</div> }
          <button class="btn" style="width:100%;justify-content:center" [disabled]="loading()">
            @if (loading()) { <span class="spinner"></span> } Đăng nhập
          </button>
        </form>

        <p class="small muted" style="margin-top:18px;text-align:center">
          Tài khoản demo: <b>admin / admin123</b> · <b>ops / ops123</b> · <b>cn001 / cn123</b>
        </p>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private auth = inject(AuthService);
  private router = inject(Router);
  username = '';
  password = '';
  loading = signal(false);
  error = signal('');

  submit() {
    if (!this.username || !this.password) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.login(this.username, this.password).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: err => {
        this.loading.set(false);
        this.error.set(err?.error?.error || 'Đăng nhập thất bại');
      },
    });
  }
}
