import { Component, inject, OnInit, signal } from '@angular/core';
import { SlicePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { DashboardSummary } from '../../core/models';
import { DateTimePipe, TimeAgoPipe } from '../../core/format.pipe';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, SlicePipe, DateTimePipe, TimeAgoPipe],
  template: `
    @if (loading()) {
      <div class="loading-page"><span class="spinner"></span> Đang tải dữ liệu…</div>
    } @else {
      @if (data(); as d) {
      <div class="page-head">
        <div>
          <h1>Tổng quan sự cố giao ban</h1>
          <div class="sub">Toàn chuỗi 100 chi nhánh · cập nhật {{ now | timeAgo }}</div>
        </div>
        <a class="btn" routerLink="/incidents">Xem danh sách sự cố →</a>
      </div>

      <div class="stat-grid">
        <div class="stat primary"><div class="num">{{ d.total }}</div><div class="lbl">Tổng sự cố</div></div>
        <div class="stat"><div class="num">{{ d.newCount }}</div><div class="lbl">Mới ghi nhận</div></div>
        <div class="stat warn"><div class="num">{{ d.processingCount }}</div><div class="lbl">Đang xử lý</div></div>
        <div class="stat danger"><div class="num">{{ d.overdueCount }}</div><div class="lbl">Quá hạn xử lý</div></div>
        <div class="stat warn"><div class="num">{{ d.soonCount }}</div><div class="lbl">Sắp tới hạn</div></div>
        <div class="stat danger"><div class="num">{{ d.pendingDuplicateGroups }}</div><div class="lbl">Nhóm trùng chờ xác nhận</div></div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
        <div class="card">
          <h3>Sự cố theo nhóm</h3>
          @for (c of d.byCategory; track c.name) {
            <div class="bar-row">
              <span>{{ c.name }}</span>
              <div class="bar-track"><div class="bar-fill" [style.width.%]="pct(c.count, d.total)"></div></div>
              <span class="muted">{{ c.count }}</span>
            </div>
          }
        </div>
        <div class="card">
          <h3>Top chi nhánh nhiều sự cố</h3>
          @for (b of d.topBranches.slice(0, 8); track b.branchId) {
            <div class="bar-row">
              <span title="{{ b.branchName }}">{{ b.branchName | slice:0:24 }}</span>
              <div class="bar-track"><div class="bar-fill" [class.danger]="b.overdue > 0" [style.width.%]="pct(b.count, maxBranch(d))"></div></div>
              <span class="muted">{{ b.count }}@if (b.overdue > 0) { <b style="color:var(--c-danger)">({{ b.overdue }} quá hạn)</b> }</span>
            </div>
          }
        </div>
      </div>

      <div class="card">
        <h3>Sự cố mới nhất</h3>
        <div class="table-wrap" style="border:none;box-shadow:none">
          <table class="tbl">
            <thead><tr><th>Mã</th><th>Chi nhánh</th><th>Tiêu đề</th><th>Mức độ</th><th>Ghi nhận</th><th>Trạng thái</th></tr></thead>
            <tbody>
              @for (i of d.recent; track i.id) {
                <tr>
                  <td class="small muted">{{ i.code }}</td>
                  <td>{{ i.branchName }}</td>
                  <td>{{ i.title }}</td>
                  <td><span class="badge sev-{{ i.severityId }}">{{ i.severityName }}</span></td>
                  <td class="small muted">{{ i.reportedAt | timeAgo }}</td>
                  <td><span class="badge st-{{ i.status }}">{{ statusVi(i.status) }}</span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
      }
    }
  `,
})
export class DashboardComponent implements OnInit {
  private api = inject(ApiService);
  data = signal<DashboardSummary | null>(null);
  loading = signal(true);
  now = Date.now();

  ngOnInit() {
    this.api.dashboard().subscribe({
      next: d => { this.data.set(d); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  statusVi(s: string): string {
    return ({ new: 'Mới', processing: 'Đang xử lý', resolved: 'Đã xử lý', closed: 'Đã đóng' } as Record<string, string>)[s] || s;
  }
  pct(v: number, total: number): number { return total > 0 ? Math.max(3, (v / total) * 100) : 0; }
  maxBranch(d: DashboardSummary): number { return Math.max(1, ...d.topBranches.map(b => b.count)); }
}
