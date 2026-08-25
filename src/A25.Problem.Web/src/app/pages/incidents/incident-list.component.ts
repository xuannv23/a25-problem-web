import { Component, inject, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService, IncidentFilter } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Branch, Category, Severity, Incident } from '../../core/models';
import { DateTimePipe, TimeAgoPipe, HoursLeftPipe } from '../../core/format.pipe';
import { IncidentCreateModalComponent, IncidentDetailModalComponent } from './incident-dialogs.component';

@Component({
  selector: 'app-incident-list',
  imports: [FormsModule, DateTimePipe, TimeAgoPipe, HoursLeftPipe, IncidentCreateModalComponent, IncidentDetailModalComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>Danh sách sự cố giao ban</h1>
        <div class="sub">{{ page().total }} sự cố · lọc theo bộ lọc hiện tại</div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn secondary" (click)="exportExcel('all')">⬇ Xuất Excel danh sách</button>
        <button class="btn danger" (click)="exportExcel('overdue')">⬇ Xuất sự cố quá hạn</button>
        <button class="btn" (click)="showCreate.set(true)">＋ Ghi nhận sự cố</button>
      </div>
    </div>

    <div class="card" style="padding:14px 18px">
      <div class="toolbar" style="margin-bottom:0">
        <select [(ngModel)]="f.branchId" (change)="reload()" name="fBranch">
          <option [ngValue]="undefined">Tất cả chi nhánh</option>
          @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }}</option> }
        </select>
        <select [(ngModel)]="f.categoryId" (change)="reload()" name="fCat">
          <option [ngValue]="undefined">Mọi nhóm sự cố</option>
          @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
        </select>
        <select [(ngModel)]="f.severityId" (change)="reload()" name="fSev">
          <option [ngValue]="undefined">Mọi mức độ</option>
          @for (s of severities(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
        </select>
        <select [(ngModel)]="f.status" (change)="reload()" name="fStatus">
          <option value="">Mọi trạng thái</option>
          <option value="new">Mới</option>
          <option value="processing">Đang xử lý</option>
          <option value="resolved">Đã xử lý</option>
          <option value="closed">Đã đóng</option>
        </select>
        <select [(ngModel)]="f.deadline" (change)="reload()" name="fDeadline">
          <option value="">Hạn xử lý: tất cả</option>
          <option value="overdue">🔴 Quá hạn</option>
          <option value="soon">🟡 Sắp tới hạn</option>
          <option value="ok">🟢 Trong hạn</option>
        </select>
        <div class="grow"></div>
        <input type="text" [(ngModel)]="f.q" (keyup.enter)="reload()" name="fQ" placeholder="🔍 Tìm theo mã, tiêu đề…" style="min-width:220px">
        <button class="btn secondary sm" (click)="reload()">Tìm</button>
      </div>
    </div>

    @if (loading()) {
      <div class="loading-page"><span class="spinner"></span> Đang tải…</div>
    } @else {
      <div class="table-wrap" style="margin-top:14px">
        <table class="tbl">
          <thead>
            <tr>
              <th>Mã</th><th style="min-width:220px">Tiêu đề</th><th>Chi nhánh</th><th>Nhóm</th>
              <th>Mức độ</th><th>Hạn xử lý</th><th>Trạng thái</th><th>Ghi nhận</th>
            </tr>
          </thead>
          <tbody>
            @for (i of items(); track i.id) {
              <tr class="clickable" (click)="openDetail(i)">
                <td class="small muted">
                  {{ i.code }}
                  @if (i.duplicateGroupId) { <span title="Thuộc nhóm trùng lặp" style="cursor:help">🔁</span> }
                </td>
                <td>
                  <b>{{ i.title }}</b>
                  @if (i.sourceType === 'word') { <span class="badge sev-4" style="margin-left:6px">📄 Word</span> }
                </td>
                <td class="small">{{ i.branchName }}</td>
                <td class="small">{{ i.categoryName }}</td>
                <td><span class="badge sev-{{ i.severityId }}">{{ i.severityName }}</span></td>
                <td>
                  <span class="badge dl-{{ i.deadlineStatus }}">{{ deadlineVi(i) }}</span>
                  <div class="small muted" style="margin-top:3px">{{ i.deadlineAt | dateTime }}</div>
                </td>
                <td><span class="badge st-{{ i.status }}">{{ statusVi(i.status) }}</span></td>
                <td class="small muted">{{ i.reportedAt | timeAgo }}</td>
              </tr>
            } @empty {
              <tr><td colspan="8" style="text-align:center;padding:30px" class="muted">Không có sự cố nào khớp bộ lọc</td></tr>
            }
          </tbody>
        </table>
      </div>

      <div class="pager">
        <span class="small muted">Trang {{ page().page }} / {{ totalPages() }} · {{ page().total }} sự cố</span>
        <button class="btn sm secondary" [disabled]="page().page <= 1" (click)="goto(page().page - 1)">← Trước</button>
        <button class="btn sm secondary" [disabled]="page().page >= totalPages()" (click)="goto(page().page + 1)">Sau →</button>
      </div>
    }

    @if (showCreate()) {
      <app-incident-create-modal (close)="onCreateClosed()" />
    }
    @if (detail(); as d) {
      <app-incident-detail-modal [item]="d" (close)="detail.set(null)" (saved)="onSaved($event)" />
    }
  `,
})
export class IncidentListComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  branches = signal<Branch[]>([]);
  categories = signal<Category[]>([]);
  severities = signal<Severity[]>([]);
  items = signal<Incident[]>([]);
  page = signal({ page: 1, pageSize: 20, total: 0 });
  loading = signal(true);
  showCreate = signal(false);
  detail = signal<Incident | null>(null);

  f: IncidentFilter = { page: 1, pageSize: 20 };

  ngOnInit() {
    this.api.branches().subscribe(b => this.branches.set(b));
    this.api.categories().subscribe(c => this.categories.set(c));
    this.api.severities().subscribe(s => this.severities.set(s));
    const u = this.auth.user();
    if (u?.role === 'branch' && u.branchId) this.f.branchId = u.branchId;
    this.reload();
  }

  reload() {
    this.loading.set(true);
    this.f.page = this.f.page || 1;
    this.api.incidents(this.f).subscribe({
      next: r => {
        this.items.set(r.items);
        this.page.set({ page: r.page, pageSize: r.pageSize, total: r.total });
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  goto(p: number) { this.f.page = p; this.reload(); }
  totalPages(): number { return Math.max(1, Math.ceil(this.page().total / this.page().pageSize)); }
  openDetail(i: Incident) { this.detail.set(i); }
  onCreateClosed() { this.showCreate.set(false); this.reload(); }
  onSaved(_i: Incident) { this.detail.set(null); this.reload(); }

  statusVi(s: string): string {
    return ({ new: 'Mới', processing: 'Đang xử lý', resolved: 'Đã xử lý', closed: 'Đã đóng' } as Record<string, string>)[s] || s;
  }
  deadlineVi(i: Incident): string {
    return ({ ok: 'Trong hạn', soon: 'Sắp tới hạn', overdue: 'Quá hạn', done: i.deadlineLate ? 'Xong (muộn)' : 'Hoàn thành' } as Record<string, string>)[i.deadlineStatus];
  }

  /** Tải file Excel qua fetch (kèm token) rồi trigger download */
  async exportExcel(type: string) {
    const token = this.auth.token;
    const url = this.api.exportUrl(type, { branchId: this.f.branchId });
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { alert('Lỗi khi xuất Excel'); return; }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `a25-${type}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
