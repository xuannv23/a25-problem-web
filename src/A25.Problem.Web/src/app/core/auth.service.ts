import { Injectable, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
import { ApiService } from './api.service';
import { User } from './models';

const TOKEN_KEY = 'a25_token';
const USER_KEY = 'a25_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private api = inject(ApiService);
  private router = inject(Router);

  readonly user = signal<User | null>(this.readStoredUser());
  readonly isAuthenticated = computed(() => !!this.user());
  readonly roleLabel = computed(() => {
    const r = this.user()?.role;
    return r === 'admin' ? 'Quản trị hệ thống' : r === 'ops' ? 'Phòng Vận hành' : 'Chi nhánh';
  });

  private readStoredUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch { return null; }
  }

  get token(): string | null { return localStorage.getItem(TOKEN_KEY); }

  login(username: string, password: string) {
    return this.api.login(username, password).pipe(
      tap(res => {
        localStorage.setItem(TOKEN_KEY, res.token);
        localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        this.user.set(res.user);
      }),
    );
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.user.set(null);
    this.router.navigate(['/login']);
  }

  /** Người dùng chi nhánh chỉ thao tác trong phạm vi chi nhánh của mình */
  effectiveBranchId(requested?: number): number | undefined {
    const u = this.user();
    if (u?.role === 'branch' && u.branchId) return u.branchId;
    return requested;
  }
}
