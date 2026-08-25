import { Component, inject, signal, OnInit } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { DuplicateGroup, Incident } from '../../core/models';
import { DateTimePipe } from '../../core/format.pipe';

@Component({
  selector: 'app-duplicates',
  imports: [DateTimePipe],
  template: `
    <div class="page-head">
      <div>
        <h1>Sự cố trùng lặp chờ xác nhận</h1>
        <div class="sub">AI phát hiện các sự cố nghi ngờ trùng — xác nhận gộp hoặc loại trừ</div>
      </div>
      <button class="btn secondary" (click)="load()">↻ Tải lại</button>
    </div>

    @if (loading()) {
      <div class="loading-page"><span class="spinner"></span> Đang tải…</div>
    } @else if (!groups().length) {
      <div class="card" style="text-align:center;padding:40px">
        <div style="font-size:40px">🎉</div>
        <h3 style="margin-top:8px">Không có nhóm trùng lặp nào chờ xác nhận</h3>
        <p class="muted">Các sự cố mới sẽ được tự động kiểm tra trùng khi ghi nhận hoặc upload Word.</p>
      </div>
    } @else {
      @for (g of groups(); track g.id) {
        <div class="dup-card">
          <div class="dup-head">
            <b>Nhóm #{{ g.id }}</b>
            <span class="badge sev-2">độ tương đồng {{ (g.similarity * 100).toFixed(0) }}%</span>
            <span class="small muted">phát hiện {{ g.createdAt | dateTime }}</span>
            <div class="grow" style="flex:1"></div>
            <button class="btn sm ok" [disabled]="busy() === g.id" (click)="confirm(g, true)">✓ Trùng — gộp về sự cố gốc</button>
            <button class="btn sm secondary" [disabled]="busy() === g.id" (click)="confirm(g, false)">✗ Không trùng</button>
          </div>
          <div class="dup-members">
            @for (m of g.members; track m.id) {
              <div class="dup-member" [class.master]="m.id === g.masterId">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <b>{{ m.code }}</b>
                  @if (m.id === g.masterId) { <span class="badge sev-3">sự cố gốc</span> }
                  <span class="badge st-{{ m.status }}">{{ statusVi(m.status) }}</span>
                  <span class="small muted">{{ m.branchName }} · {{ m.categoryName }} · ghi nhận {{ m.reportedAt | dateTime }}</span>
                </div>
                <div style="margin-top:4px">{{ m.title }}</div>
                @if (m.description) { <div class="small muted" style="margin-top:2px">{{ m.description }}</div> }
              </div>
            }
          </div>
        </div>
      }
    }
  `,
})
export class DuplicatesComponent implements OnInit {
  private api = inject(ApiService);
  groups = signal<DuplicateGroup[]>([]);
  loading = signal(true);
  busy = signal<number | null>(null);

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.api.duplicates('pending').subscribe({
      next: g => { this.groups.set(g); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  confirm(g: DuplicateGroup, isDuplicate: boolean) {
    this.busy.set(g.id);
    this.api.confirmDuplicate(g.id, isDuplicate).subscribe({
      next: () => this.load(),
      error: () => this.busy.set(null),
    });
  }

  statusVi(s: string): string {
    return ({ new: 'Mới', processing: 'Đang xử lý', resolved: 'Đã xử lý', closed: 'Đã đóng' } as Record<string, string>)[s] || s;
  }
}
