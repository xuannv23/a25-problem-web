// db.mjs — kho dữ liệu JSON + seed data (100 chi nhánh, sự cố mẫu)
// Preview runtime — cùng data model với backend .NET (src/A25.Problem.Api)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.A25_DB_PATH || path.join(__dirname, 'data.json');

export const SEVERITIES = [
  { id: 1, name: 'Khẩn cấp', slaHours: 4 },
  { id: 2, name: 'Cao', slaHours: 24 },
  { id: 3, name: 'Trung bình', slaHours: 72 },
  { id: 4, name: 'Thấp', slaHours: 168 },
];

export const CATEGORIES = [
  { id: 1, name: 'Điện' },
  { id: 2, name: 'Nước' },
  { id: 3, name: 'Mạng / IT' },
  { id: 4, name: 'Thiết bị phòng' },
  { id: 5, name: 'PCCC / ANTT' },
  { id: 6, name: 'Thái độ / Dịch vụ' },
  { id: 7, name: 'Khác' },
];

const REGIONS = ['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Quảng Ninh', 'Nha Trang', 'Vũng Tàu', 'Huế', 'Đà Lạt', 'Cần Thơ'];
const STREETS = ['Nguyễn Du', 'Lê Duẩn', 'Trần Hưng Đạo', 'Lý Thường Kiệt', 'Bà Triệu', 'Hàng Bông', 'Cầu Gỗ', 'Mã Mây', 'Giảng Võ', 'Kim Mã', 'Nguyễn Chí Thanh', 'Láng Hạ', 'Thái Hà', 'Giải Phóng', 'Lê Thánh Tông', 'Ngô Quyền', 'Phan Chu Trinh', 'Đinh Tiên Hoàng', 'Hàng Gai', 'Tống Duy Tân'];

function makeBranches() {
  const branches = [];
  for (let i = 1; i <= 100; i++) {
    const region = REGIONS[(i - 1) % REGIONS.length];
    const street = STREETS[Math.floor((i - 1) / REGIONS.length) % STREETS.length];
    branches.push({
      id: i,
      code: `CN${String(i).padStart(3, '0')}`,
      name: `A25 Hotel ${street} ${((i - 1) % 5) + 1}`,
      region,
      isActive: true,
    });
  }
  return branches;
}

function makeUsers() {
  const users = [
    { id: 1, username: 'admin', password: 'admin123', fullName: 'Quản trị hệ thống', role: 'admin', branchId: null },
    { id: 2, username: 'ops', password: 'ops123', fullName: 'Phòng Vận hành', role: 'ops', branchId: null },
    { id: 3, username: 'cn001', password: 'cn123', fullName: 'Lễ tân Chi nhánh 001', role: 'branch', branchId: 1 },
    { id: 4, username: 'cn002', password: 'cn123', fullName: 'Lễ tân Chi nhánh 002', role: 'branch', branchId: 2 },
    { id: 5, username: 'ql001', password: 'ql123', fullName: 'Quản lý Chi nhánh 001', role: 'branch', branchId: 1 },
  ];
  return users;
}

// ---- Sự cố mẫu (có chủ đích: trùng lặp + quá hạn) ----
const H = 3600_000;
const now = () => Date.now();

function inc(id, branchId, categoryId, severityId, title, description, hoursAgoReported, status, opts = {}) {
  const sev = SEVERITIES.find(s => s.id === severityId);
  const reportedAt = now() - hoursAgoReported * H;
  const occurredAt = opts.occurredHoursBeforeReport != null ? reportedAt - opts.occurredHoursBeforeReport * H : reportedAt - 1 * H;
  return {
    id,
    code: `SC-${String(id).padStart(5, '0')}`,
    branchId, categoryId, severityId,
    title, description,
    occurredAt, reportedAt,
    deadlineAt: reportedAt + sev.slaHours * H,
    status,
    assignee: opts.assignee || '',
    resolutionNote: opts.resolutionNote || '',
    sourceType: opts.sourceType || 'form',
    sourceFileName: opts.sourceFileName || null,
    createdById: opts.createdById || 3,
    createdAt: reportedAt,
    resolvedAt: opts.resolvedAt || null,
    duplicateGroupId: opts.duplicateGroupId || null,
  };
}

function makeIncidents() {
  const list = [
    // Nhóm trùng lặp có chủ đích #1 (chờ xác nhận): rò rỉ nước phòng 302 - CN1
    inc(1, 1, 2, 2, 'Rò rỉ nước nhà vệ sinh phòng 302', 'Nước rò từ đường ống nhà vệ sinh phòng 302 chảy xuống trần phòng 202, đã khóa van tạm thời.', 30, 'processing', { assignee: 'Nguyễn Văn Bảo trì' }),
    inc(2, 1, 2, 2, 'Nhà vệ sinh phòng 302 bị rò nước xuống tầng dưới', 'Khách phản ánh trần phòng 202 bị thấm nước, nghi do nhà vệ sinh phòng 302 rò rỉ.', 6, 'new', { sourceType: 'word', sourceFileName: 'bao-cao-giao-ban-cn001.docx' }),

    // Nhóm trùng lặp có chủ đích #2 (chờ xác nhận): mất mạng internet - CN3
    inc(3, 3, 3, 2, 'Mất kết nối internet toàn bộ tầng 5', 'Tầng 5 không truy cập được wifi, modem tầng 5 đèn LOS đỏ, đã gọi nhà mạng.', 50, 'processing', { assignee: 'IT hội sở' }),
    inc(4, 3, 3, 3, 'Khách phàn nàn wifi tầng 5 không vào được mạng', 'Nhiều khách phản ánh không kết nối được wifi tầng 5 từ đêm qua.', 20, 'new'),

    // Sự cố quá hạn (đã quá deadline mà vẫn mở)
    inc(5, 2, 1, 1, 'Chập điện tủ điện tầng 3, nhảy aptomat liên tục', 'Tủ điện tầng 3 nhảy aptomat 3 lần trong đêm, nghi chập đường dây ổ cắm hành lang. Cần xử lý khẩn cấp.', 40, 'processing', { assignee: 'Trần Thị Điện' }),
    inc(6, 4, 4, 2, 'Điều hòa phòng 501 không mát', 'Khách phản ánh điều hòa phòng 501 không lạnh, đã vệ sinh lưới lọc nhưng không cải thiện.', 120, 'new'),
    inc(7, 5, 2, 3, 'Máy nước nóng phòng 205 không hoạt động', 'Máy nước nóng phòng 205 bật không lên đèn, khách không có nước nóng.', 90, 'processing', { assignee: 'Bảo trì ca sáng' }),

    // Sự cố sắp tới hạn
    inc(8, 6, 5, 1, 'Đầu báo khói tầng 7 báo giả liên tục', 'Đầu báo khói khu vực hành lang tầng 7 kêu 2 lần dù không có cháy, cần kiểm tra khẩn.', 2, 'new'),
    inc(9, 7, 6, 3, 'Khách phản ánh nhân viên ca đêm thiếu nhiệt tình', 'Khách phòng 408 phản ánh lễ tân ca đêm hỗ trợ chậm khi đổi phòng.', 55, 'processing', { assignee: 'Quản lý chi nhánh' }),

    // Sự cố đã xử lý / đóng (đúng hạn)
    inc(10, 1, 4, 3, 'Tivi phòng 604 không lên hình', 'Tivi phòng 604 có tiếng không có hình, đã thay cáp HDMI và kiểm tra nguồn.', 70, 'closed', { resolutionNote: 'Thay cáp HDMI, hoạt động bình thường.', resolvedAt: now() - 50 * H }),
    inc(11, 8, 1, 3, 'Đèn hành lang tầng 2 nhấp nháy', 'Đèn led hành lang tầng 2 nhấp nháy khó chịu, đã thay bóng mới.', 100, 'closed', { resolutionNote: 'Thay bóng led mới.', resolvedAt: now() - 80 * H }),
    inc(12, 9, 3, 4, 'Máy in lễ tân kẹt giấy thường xuyên', 'Máy in hóa đơn lễ tân hay kẹt giấy, đã vệ sinh trục cuốn.', 140, 'resolved', { resolutionNote: 'Vệ sinh trục cuốn, theo dõi thêm.', resolvedAt: now() - 30 * H }),
    inc(13, 10, 2, 3, 'Áp lực nước yếu tầng 6', 'Nước tầng 6 chảy yếu vào giờ cao điểm sáng, nghi bơm tăng áp chưa chạy đủ.', 26, 'processing', { assignee: 'Bảo trì' }),
    inc(14, 2, 4, 3, 'Khóa từ phòng 310 chập chờn', 'Khóa từ phòng 310 lúc nhận lúc không, đã thay pin vẫn chưa ổn.', 12, 'new'),
    inc(15, 1, 6, 4, 'Khách góp ý buffet sáng ít món', 'Khách đoàn góp ý buffet sáng ít lựa chọn, chuyển bộ phận F&B ghi nhận.', 80, 'closed', { resolutionNote: 'F&B bổ sung thực đơn.', resolvedAt: now() - 60 * H }),
    inc(16, 3, 1, 2, 'Mất điện cục bộ tầng 4 do quá tải', 'Tầng 4 mất điện 15 phút do quá tải đường dây, đã tách bớt tải sang pha khác.', 34, 'resolved', { resolutionNote: 'Cân pha lại tải tầng 4.', resolvedAt: now() - 10 * H }),
    inc(17, 11, 5, 2, 'Cửa thoát hiểm tầng 1 bị chặn bởi đồ đạc', 'Kiểm tra nội bộ phát hiện cửa thoát hiểm tầng 1 bị chặn bởi thùng hàng, cần xử lý ngay.', 8, 'new'),
    inc(18, 12, 7, 4, 'Thang máy số 2 kêu to khi chạy', 'Thang máy số 2 có tiếng kêu bất thường từ hôm qua, đã đăng ký bảo trì.', 60, 'processing', { assignee: 'Hãng thang máy' }),
    inc(19, 6, 2, 2, 'Tắc đường ống thoát nước khu bếp', 'Nước thoát chậm khu bếp, nghi tắc mỡ, đã gọi dịch vụ thông cống.', 15, 'processing', { assignee: 'Dịch vụ thông cống' }),
    inc(20, 13, 4, 3, 'Tủ lạnh mini phòng 702 không lạnh', 'Tủ lạnh mini phòng 702 không lạnh, đã kiểm tra nguồn và thermostat.', 45, 'new'),
  ];

  // Đánh dấu nhóm trùng lặp đang chờ xác nhận (giống như kết quả AI phát hiện)
  // (nhóm được tạo ở makeDuplicateGroups, gắn duplicateGroupId tương ứng)
  list[0].duplicateGroupId = 1;
  list[1].duplicateGroupId = 1;
  list[2].duplicateGroupId = 2;
  list[3].duplicateGroupId = 2;
  return list;
}

function makeDuplicateGroups() {
  return [
    { id: 1, masterId: 1, similarity: 0.91, status: 'pending', confirmedById: null, confirmedAt: null, createdAt: now() - 5 * H },
    { id: 2, masterId: 3, similarity: 0.87, status: 'pending', confirmedById: null, confirmedAt: null, createdAt: now() - 18 * H },
  ];
}

function seed() {
  const db = {
    branches: makeBranches(),
    users: makeUsers(),
    categories: CATEGORIES,
    severities: SEVERITIES,
    incidents: makeIncidents(),
    duplicateGroups: makeDuplicateGroups(),
    uploadLogs: [],
    seq: { incident: 21, uploadLog: 1, duplicateGroup: 3 },
  };
  return db;
}

let _db = null;
let saveTimer = null;

export function db() {
  if (_db) return _db;
  if (fs.existsSync(DB_PATH)) {
    try {
      _db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
      return _db;
    } catch (e) {
      console.warn('[db] data.json hỏng, seed lại:', e.message);
    }
  }
  _db = seed();
  persistNow();
  return _db;
}

export function persistNow() {
  if (!_db) return;
  fs.writeFileSync(DB_PATH, JSON.stringify(_db));
}

export function persistDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistNow, 300);
}

export function nextId(kind) {
  const d = db();
  return d.seq[kind]++;
}
