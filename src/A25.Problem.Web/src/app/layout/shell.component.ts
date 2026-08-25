import { Component, inject, signal, OnInit } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ApiService } from '../core/api.service';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="logo">A25</div>
          <div><b>Sự cố giao ban</b><small>Chuỗi khách sạn A25</small></div>
        </div>
        <a class="nav-item" routerLink="/dashboard" routerLinkActive="active"><span class="ico">📊</span> Tổng quan</a>
        <a class="nav-item" routerLink="/incidents" routerLinkActive="active"><span class="ico">🗂️</span> Danh sách sự cố</a>
        <a class="nav-item" routerLink="/upload" routerLinkActive="active"><span class="ico">📄</span> Upload Word</a>
        <a class="nav-item" routerLink="/duplicates" routerLinkActive="active">
          <span class="ico">🔁</span> Trùng lặp
          @if (dupCount() > 0) { <span class="nav-count">{{ dupCount() }}</span> }
        </a>
        <a class="nav-item" routerLink="/admin" routerLinkActive="active"><span class="ico">⚙️</span> Quản trị</a>
        <div class="spacer"></div>
        <div class="userbox">
          <b>{{ auth.user()?.fullName }}</b>
          <span>{{ auth.roleLabel() }}</span>
          <br>
          <button class="btn sm secondary" (click)="auth.logout()">Đăng xuất</button>
        </div>
      </aside>
      <main class="main">
        <router-outlet />
      </main>
    </div>
  `,
})
export class ShellComponent implements OnInit {
  auth = inject(AuthService);
  private api = inject(ApiService);
  dupCount = signal(0);

  ngOnInit() {
    this.api.duplicates('pending').subscribe({
      next: g => this.dupCount.set(g.length),
      error: () => {},
    });
  }
}
