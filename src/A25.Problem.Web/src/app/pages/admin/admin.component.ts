import { Component, inject, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { Branch, Severity } from '../../core/models';

@Component({
  selector: 'app-admin',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <div>
        <h1>Quản trị hệ thống</h1>
        <div class="sub">Danh mục chi nhánh, cấu hình SLA & ngưỡng nhận diện trùng lặp</div>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:16px;align-items:start">
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <h3 style="margin:0">Danh sách chi nhánh ({{ filtered().length }}/{{ branches().length }})</h3>
          <input type="text" [(ngModel)]="q" (keyup)="applyFilter()" name="q" placeholder="🔍 Lọc chi nhánh…" style="width:220px">
        </div>
        <div class="table-wrap" style="max-height:520px;overflow:auto">
          <table class="tbl">
            <thead><tr><th>Mã</th><th>Tên chi nhánh</th><th>Khu vực</th></tr></thead>
            <tbody>
              @for (b of filtered(); track b.id) {
                <tr><td class="small muted">{{ b.code }}</td><td>{{ b.name }}</td><td class="small">{{ b.region }}</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <div class="card">
          <h3>Cấu hình SLA theo mức nghiêm trọng</h3>
          <div class="table-wrap">
            <table class="tbl">
              <thead><tr><th>Mức độ</th><th>Hạn xử lý</th><th>Ý nghĩa</th></tr></thead>
              <tbody>
                @for (s of severities(); track s.id) {
                  <tr>
                    <td><span class="badge sev-{{ s.id }}">{{ s.name }}</span></td>
                    <td><b>{{ s.slaHours }} giờ</b></td>
                    <td class="small muted">{{ slaNote(s.slaHours) }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="small muted" style="margin-top:10px">
            Hạn xử lý = thời điểm ghi nhận + SLA. Sự cố quá hạn tự động chuyển màu 🔴 trên danh sách và báo cáo.
          </p>
        </div>

        <div class="card">
          <h3>Cấu hình nhận diện trùng lặp (AI)</h3>
          <div class="field">
            <label>Ngưỡng tương đồng nghi ngờ trùng (0–1)</label>
            <input type="number" step="0.05" min="0.3" max="0.95" [(ngModel)]="threshold" name="thr">
          </div>
          <div class="field">
            <label>Cửa sổ thời gian xem xét trùng (ngày)</label>
            <input type="number" min="1" max="90" [(ngModel)]="windowDays" name="win">
          </div>
          <button class="btn sm" (click)="saveCfg()">Lưu cấu hình (demo)</button>
          @if (savedMsg()) { <div class="ok-box">{{ savedMsg() }}</div> }
          <p class="small muted" style="margin-top:10px">
            Engine hiện tại: TF-IDF cosine + bigram Dice (chạy nội bộ). Có thể chuyển sang
            Azure OpenAI embedding qua interface <code>IEmbeddingService</code> trong backend .NET.
          </p>
        </div>
      </div>
    </div>
  `,
})
export class AdminComponent implements OnInit {
  private api = inject(ApiService);
  branches = signal<Branch[]>([]);
  filtered = signal<Branch[]>([]);
  severities = signal<Severity[]>([]);
  q = '';
  threshold = 0.52;
  windowDays = 30;
  savedMsg = signal('');

  ngOnInit() {
    this.api.branches().subscribe(b => { this.branches.set(b); this.filtered.set(b); });
    this.api.severities().subscribe(s => this.severities.set(s));
  }

  applyFilter() {
    const kw = this.q.toLowerCase().trim();
    this.filtered.set(kw ? this.branches().filter(b => `${b.code} ${b.name} ${b.region}`.toLowerCase().includes(kw)) : this.branches());
  }

  slaNote(hours: number): string {
    if (hours <= 4) return 'Xử lý ngay trong ca';
    if (hours <= 24) return 'Xử lý trong ngày';
    if (hours <= 72) return 'Xử lý trong 3 ngày';
    return 'Xử lý trong tuần';
  }

  saveCfg() {
    this.savedMsg.set(`Đã lưu: ngưỡng ${this.threshold}, cửa sổ ${this.windowDays} ngày.`);
    setTimeout(() => this.savedMsg.set(''), 3000);
  }
}
