import { Component, inject, signal, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { Branch, Category, Severity, UploadParsedItem } from '../../core/models';

@Component({
  selector: 'app-upload',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>Upload file Word giao ban</h1>
        <div class="sub">Hệ thống đọc file .docx, trích xuất sự cố bằng AI — bạn xem & hiệu đính trước khi lưu</div>
      </div>
    </div>

    @if (step() === 'pick') {
      <div class="card">
        <div class="field" style="max-width:420px">
          <label>Chi nhánh nhận báo cáo <span class="req">*</span></label>
          <select [(ngModel)]="branchId" name="branch" [disabled]="lockedBranch()">
            @for (b of branches(); track b.id) { <option [ngValue]="b.id">{{ b.name }} ({{ b.code }})</option> }
          </select>
        </div>

        <div class="dropzone" [class.drag]="dragOver()"
             (click)="fileInput.click()"
             (dragover)="dragOver.set(true); $event.preventDefault()"
             (dragleave)="dragOver.set(false)"
             (drop)="onDrop($event)">
          <div style="font-size:34px;margin-bottom:8px">📄</div>
          <b>Kéo thả hoặc bấm để chọn file .docx</b>
          <div class="small muted" style="margin-top:6px">Hỗ trợ báo cáo giao ban dạng bảng hoặc đoạn văn tự do · tối đa 10MB</div>
          <input #fileInput type="file" accept=".docx" hidden (change)="onFilePicked($event)">
        </div>

        @if (fileName()) {
          <div style="margin-top:14px;display:flex;align-items:center;gap:10px">
            <span class="badge sev-3">📄 {{ fileName() }}</span>
            <button class="btn" [disabled]="parsing()" (click)="parse()">
              @if (parsing()) { <span class="spinner"></span> Đang đọc file… } @else { Đọc & trích xuất sự cố → }
            </button>
          </div>
        }
        @if (error()) { <div class="error-box">{{ error() }}</div> }
      </div>
    }

    @if (step() === 'review') {
      <div class="warn-box">
        🤖 AI đã đọc file <b>{{ fileName() }}</b> theo dạng <b>{{ parseMode() === 'table' ? 'bảng biểu' : 'đoạn văn tự do' }}</b>
        và trích xuất <b>{{ editItems().length }} sự cố</b>. Hãy kiểm tra & hiệu đính từng dòng trước khi lưu.
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <div class="table-wrap" style="border:none;box-shadow:none;border-radius:0">
          <table class="tbl">
            <thead>
              <tr>
                <th style="width:34px"><input type="checkbox" [checked]="allChecked()" (change)="toggleAll($event)"></th>
                <th style="min-width:240px">Tiêu đề sự cố</th><th style="min-width:180px">Mô tả</th>
                <th>Nhóm</th><th>Mức độ</th><th>Thời điểm</th>
              </tr>
            </thead>
            <tbody>
              @for (it of editItems(); track $index; let idx = $index) {
                <tr>
                  <td><input type="checkbox" [(ngModel)]="checked[idx]" name="chk{{idx}}"></td>
                  <td><input type="text" [(ngModel)]="it.title" name="t{{idx}}"></td>
                  <td><input type="text" [(ngModel)]="it.description" name="d{{idx}}"></td>
                  <td>
                    <select [(ngModel)]="it.categoryId" name="c{{idx}}">
                      @for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }
                    </select>
                  </td>
                  <td>
                    <select [(ngModel)]="it.severityId" name="s{{idx}}">
                      @for (s of severities(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
                    </select>
                  </td>
                  <td class="small muted">{{ it._timeCell || '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:space-between;margin-top:14px">
        <button class="btn secondary" (click)="reset()">← Chọn file khác</button>
        <button class="btn ok" [disabled]="saving()" (click)="confirm()">
          @if (saving()) { <span class="spinner"></span> }
          ✅ Xác nhận lưu {{ checkedCount() }} sự cố (kèm kiểm tra trùng lặp)
        </button>
      </div>
    }

    @if (step() === 'done') {
      <div class="card" style="text-align:center;padding:40px">
        <div style="font-size:44px">✅</div>
        <h3 style="margin-top:8px">Đã lưu {{ doneInfo().created }} sự cố từ file {{ doneInfo().fileName }}</h3>
        @if (doneInfo().dupCount > 0) {
          <div class="warn-box" style="text-align:left;max-width:560px;margin:12px auto">
            🔁 <b>Phát hiện {{ doneInfo().dupCount }} sự cố nghi ngờ trùng lặp</b> với dữ liệu hiện có.
            Vào mục <b>Trùng lặp</b> ở menu trái để xác nhận gộp.
          </div>
        }
        <div style="display:flex;gap:10px;justify-content:center;margin-top:14px">
          <button class="btn secondary" (click)="reset()">Upload file khác</button>
          <button class="btn" routerLink="/incidents" (click)="gotoList()">Xem danh sách sự cố</button>
        </div>
      </div>
    }
  `,
})
export class UploadComponent implements OnInit {
  api = inject(ApiService);
  private auth = inject(AuthService);

  branches = signal<Branch[]>([]);
  categories = signal<Category[]>([]);
  severities = signal<Severity[]>([]);
  lockedBranch = signal(false);

  branchId = 1;
  file: File | null = null;
  fileName = signal('');
  parsing = signal(false);
  saving = signal(false);
  dragOver = signal(false);
  error = signal('');

  step = signal<'pick' | 'review' | 'done'>('pick');
  parseMode = signal('');
  parseResult: UploadParsedItem[] = [];
  editItems = signal<(UploadParsedItem & { _timeCell?: string })[]>([]);
  checked: boolean[] = [];
  doneInfo = signal({ created: 0, dupCount: 0, fileName: '' });

  ngOnInit() {
    this.api.branches().subscribe(b => {
      this.branches.set(b);
      const u = this.auth.user();
      if (u?.role === 'branch' && u.branchId) { this.branchId = u.branchId; this.lockedBranch.set(true); }
    });
    this.api.categories().subscribe(c => this.categories.set(c));
    this.api.severities().subscribe(s => this.severities.set(s));
  }

  onFilePicked(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.setFile(f);
  }
  onDrop(e: DragEvent) {
    e.preventDefault();
    this.dragOver.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) this.setFile(f);
  }
  setFile(f: File) {
    this.error.set('');
    if (!f.name.toLowerCase().endsWith('.docx')) {
      this.error.set('Chỉ hỗ trợ file .docx (bản xem trước). Vui lòng chọn file Word đúng định dạng.');
      return;
    }
    this.file = f;
    this.fileName.set(f.name);
  }

  parse() {
    if (!this.file) return;
    this.parsing.set(true);
    this.error.set('');
    this.api.parseWord(this.file, this.branchId).subscribe({
      next: r => {
        this.parsing.set(false);
        if (!r.items.length) {
          this.error.set('Không trích xuất được sự cố nào từ file. Kiểm tra nội dung file hoặc nhập bằng form.');
          return;
        }
        this.parseResult = r.items;
        this.parseMode.set(r.mode);
        this.editItems.set(r.items.map(i => ({ ...i })));
        this.checked = r.items.map(() => true);
        this.step.set('review');
      },
      error: e => {
        this.parsing.set(false);
        this.error.set(e?.error?.error || 'Không đọc được file');
      },
    });
  }

  allChecked(): boolean { return this.checked.length > 0 && this.checked.every(c => c); }
  toggleAll(e: Event) {
    const v = (e.target as HTMLInputElement).checked;
    this.checked = this.checked.map(() => v);
  }
  checkedCount(): number { return this.checked.filter(c => c).length; }

  confirm() {
    const items = this.editItems().filter((_, i) => this.checked[i]);
    if (!items.length) return;
    this.saving.set(true);
    this.api.confirmUpload(this.branchId, this.fileName(), items).subscribe({
      next: r => {
        this.saving.set(false);
        this.doneInfo.set({ created: r.createdCount, dupCount: r.duplicatesFound.length, fileName: this.fileName() });
        this.step.set('done');
      },
      error: e => {
        this.saving.set(false);
        this.error.set(e?.error?.error || 'Lỗi khi lưu sự cố');
      },
    });
  }

  reset() {
    this.step.set('pick');
    this.file = null;
    this.fileName.set('');
    this.error.set('');
  }

  gotoList() { /* routerLink xử lý */ }
}
