import { Component, inject, signal, input, output, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Branch, Category, Severity, Incident, SimilarMatch } from '../../core/models';
import { DateTimePipe, HoursLeftPipe } from '../../core/format.pipe';

/* ============ MODAL TẠO SỰ CỐ ============ */
@Component({
  selector: 'app-incident-create-modal',
  imports: [FormsModule],
  template: `
    <div class="modal-backdrop" (click)="close.emit()">
      <div class="modal" (click)="$event.stopPropagation()">
        <div class="modal-head">
          <h3>Ghi nhận sự cố mới</h3>
          <button class="x-btn" (click)="close.emit()">×</button>
        </div>
        <div class="modal-body">
          @if (savedResult(); as r) {
            <div class="ok-box">✅ Đã tạo sự cố <b>{{ r.incident.code }}</b> — {{ r.incident.title }}</div>
            @if (r.similarIncidents.length) {
              <div class="warn-box">
                ⚠️ <b>Phát hiện {{ r.similarIncidents.length }} sự cố tương tự (nghi ngờ trùng lặp):</b>
                <ul style="margin:8px 0 0;padding-left:18px">
                  @for (m of r.similarIncidents; track m.incident.id) {
                    <li><b>{{ m.incident.code }}</b> — {{ m.incident.title }} <span class="muted">({{ m.incident.branchName }}, độ giống {{ (m.score * 100).toFixed(0) }}%)</span></li>
                  }
                </ul>
                <div class="small" style="margin-top:6px">Hệ thống đã tạo nhóm trùng lặp — kiểm tra tại mục <b>Trùng lặp</b> để xác nhận gộp.</div>
              </div>
            }
            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:8px">
              <button class="btn secondary" (click)="resetForm()">Tiếp tục nhập sự cố khác</button>
              <button class="btn" (click)="close.emit()">Đóng</button>
            </div>
          } @else {
            <form (ngSubmit)="submit()">
              <div class="form-grid">
                <div class="field">
                  <label>Chi nhánh <span class="req">*</span></label>
                  <select name="branchId" [(ngModel)]="form.branchId" [disabled]="lockedBranch()">
                    @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }} ({{ b.code }})</option> }
                  </select>
                </div>
                <div class="field">
                  <label>Nhóm sự cố <span class="req">*</span></label>
                  <select name="categoryId" [(ngModel)]="form.categoryId">
                    @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
                  </select>
                </div>
                <div class="field">
                  <label>Mức nghiêm trọng <span class="req">*</span></label>
                  <select name="severityId" [(ngModel)]="form.severityId">
                    @for (s of severities(); track s.id) { <option [ngValue]="s.id">{{ s.name }} — SLA {{ s.slaHours }}h</option> }
                  </select>
                </div>
                <div class="field">
                  <label>Thời điểm xảy ra</label>
                  <input type="datetime-local" name="occurredAt" [(ngModel)]="form.occurredAt">
                </div>
                <div class="field full">
                  <label>Tiêu đề sự cố <span class="req">*</span></label>
                  <input type="text" name="title" [(ngModel)]="form.title" placeholder="vd: Điều hòa phòng 302 không mát" required>
                </div>
                <div class="field full">
                  <label>Mô tả chi tiết</label>
                  <textarea name="description" [(ngModel)]="form.description" placeholder="Mô tả sự cố, tình trạng hiện tại, việc đã làm tạm thời…"></textarea>
                </div>
              </div>
              @if (error()) { <div class="error-box">{{ error() }}</div> }
              <div style="display:flex;gap:10px;justify-content:flex-end">
                <button type="button" class="btn secondary" (click)="close.emit()">Hủy</button>
                <button class="btn" [disabled]="saving()">
                  @if (saving()) { <span class="spinner"></span> } Lưu & kiểm tra trùng lặp
                </button>
              </div>
            </form>
          }
        </div>
      </div>
    </div>
  `,
})
export class IncidentCreateModalComponent implements OnInit {
  api = inject(ApiService);
  private auth = inject(AuthService);
  close = output<void>();

  branches = signal<Branch[]>([]);
  categories = signal<Category[]>([]);
  severities = signal<Severity[]>([]);
  lockedBranch = signal(false);
  saving = signal(false);
  error = signal('');
  savedResult = signal<{ incident: Incident; similarIncidents: SimilarMatch[] } | null>(null);

  form = {
    branchId: 1, categoryId: 4, severityId: 3, title: '', description: '', occurredAt: '',
  };

  ngOnInit() {
    this.api.branches().subscribe(b => {
      this.branches.set(b);
      const u = this.auth.user();
      if (u?.role === 'branch' && u.branchId) { this.form.branchId = u.branchId; this.lockedBranch.set(true); }
    });
    this.api.categories().subscribe(c => this.categories.set(c));
    this.api.severities().subscribe(s => this.severities.set(s));
  }

  submit() {
    if (!this.form.title.trim()) { this.error.set('Vui lòng nhập tiêu đề sự cố'); return; }
    this.saving.set(true);
    this.error.set('');
    const occurredTs = this.form.occurredAt ? new Date(this.form.occurredAt).getTime() : undefined;
    this.api.createIncident({
      branchId: this.form.branchId,
      categoryId: this.form.categoryId,
      severityId: this.form.severityId,
      title: this.form.title,
      description: this.form.description,
      occurredAt: occurredTs,
    }).subscribe({
      next: r => { this.savedResult.set(r); this.saving.set(false); },
      error: e => { this.error.set(e?.error?.error || 'Lỗi khi lưu sự cố'); this.saving.set(false); },
    });
  }

  resetForm() {
    this.form = { ...this.form, title: '', description: '', occurredAt: '' };
    this.savedResult.set(null);
  }
}

/* ============ MODAL CHI TIẾT / CẬP NHẬT SỰ CỐ ============ */
@Component({
  selector: 'app-incident-detail-modal',
  imports: [FormsModule, DateTimePipe, HoursLeftPipe],
  template: `
    @if (item(); as i) {
      <div class="modal-backdrop" (click)="close.emit()">
        <div class="modal" (click)="$event.stopPropagation()">
          <div class="modal-head">
            <h3>{{ i.code }} — Chi tiết sự cố</h3>
            <button class="x-btn" (click)="close.emit()">×</button>
          </div>
          <div class="modal-body">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
              <span class="badge st-{{ i.status }}">{{ statusVi(i.status) }}</span>
              <span class="badge dl-{{ i.deadlineStatus }}">{{ deadlineVi(i) }}</span>
              <span class="badge sev-{{ i.severityId }}">{{ i.severityName }}</span>
              @if (i.duplicateGroupId) { <span class="badge sev-2">🔁 Thuộc nhóm trùng #{{ i.duplicateGroupId }}</span> }
            </div>

            <h3 style="font-size:17px">{{ i.title }}</h3>
            <p class="muted" style="white-space:pre-wrap">{{ i.description || '(không có mô tả)' }}</p>

            <div class="form-grid">
              <div class="field"><label>Chi nhánh</label><div>{{ i.branchName }}</div></div>
              <div class="field"><label>Nhóm sự cố</label><div>{{ i.categoryName }}</div></div>
              <div class="field"><label>Thời điểm xảy ra</label><div>{{ i.occurredAt | dateTime }}</div></div>
              <div class="field"><label>Ghi nhận lúc</label><div>{{ i.reportedAt | dateTime }}</div></div>
              <div class="field"><label>Hạn xử lý</label><div><b>{{ i.deadlineAt | dateTime }}</b> <span class="muted small">({{ i.hoursToDeadline | hoursLeft }})</span></div></div>
              <div class="field"><label>Nguồn</label><div>{{ i.sourceType === 'word' ? ('📄 File Word' + (i.sourceFileName ? ': ' + i.sourceFileName : '')) : '✍️ Nhập form' }}</div></div>
            </div>

            <hr style="border:none;border-top:1px solid var(--c-border);margin:14px 0">
            <h3>Cập nhật xử lý</h3>
            <div class="form-grid">
              <div class="field">
                <label>Trạng thái</label>
                <select [(ngModel)]="upd.status" name="st">
                  <option value="new">Mới</option>
                  <option value="processing">Đang xử lý</option>
                  <option value="resolved">Đã xử lý</option>
                  <option value="closed">Đã đóng</option>
                </select>
              </div>
              <div class="field">
                <label>Người phụ trách</label>
                <input type="text" [(ngModel)]="upd.assignee" name="as" placeholder="vd: Nguyễn Văn A">
              </div>
              <div class="field full">
                <label>Ghi chú xử lý</label>
                <textarea [(ngModel)]="upd.resolutionNote" name="note" placeholder="Kết quả / cách xử lý…"></textarea>
              </div>
            </div>
            @if (error()) { <div class="error-box">{{ error() }}</div> }
          </div>
          <div class="modal-foot">
            <button class="btn secondary" (click)="close.emit()">Đóng</button>
            <button class="btn" [disabled]="saving()" (click)="save()">
              @if (saving()) { <span class="spinner"></span> } Lưu cập nhật
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class IncidentDetailModalComponent {
  api = inject(ApiService);
  item = input<Incident | null>(null);
  close = output<void>();
  saved = output<Incident>();

  saving = signal(false);
  error = signal('');
  upd = { status: '', assignee: '', resolutionNote: '' };

  ngOnInit() {
    const i = this.item();
    if (i) this.upd = { status: i.status, assignee: i.assignee || '', resolutionNote: i.resolutionNote || '' };
  }

  statusVi(s: string): string {
    return ({ new: 'Mới', processing: 'Đang xử lý', resolved: 'Đã xử lý', closed: 'Đã đóng' } as Record<string, string>)[s] || s;
  }
  deadlineVi(i: Incident): string {
    return ({ ok: 'Trong hạn', soon: 'Sắp tới hạn', overdue: 'Quá hạn', done: i.deadlineLate ? 'Xong (muộn)' : 'Hoàn thành' } as Record<string, string>)[i.deadlineStatus];
  }

  save() {
    const i = this.item();
    if (!i) return;
    this.saving.set(true);
    this.api.updateIncident(i.id, {
      status: this.upd.status as Incident['status'],
      assignee: this.upd.assignee,
      resolutionNote: this.upd.resolutionNote,
    }).subscribe({
      next: updated => { this.saved.emit(updated); this.close.emit(); this.saving.set(false); },
      error: e => { this.error.set(e?.error?.error || 'Lỗi khi cập nhật'); this.saving.set(false); },
    });
  }
}
