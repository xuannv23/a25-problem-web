# API CONTRACT — Hệ thống sự cố giao ban A25

Contract chung cho backend **.NET chính thức** (`src/A25.Problem.Api`) và
**preview runtime** (`preview-api`). JSON, UTF-8, xác thực `Authorization: Bearer <token>`.

## Auth

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/api/auth/login` | `{username, password}` → `{token, user}` |
| GET | `/api/auth/me` | Thông tin user hiện tại |

## Danh mục

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/branches` | 100 chi nhánh (mã, tên, khu vực) |
| GET | `/api/categories` | Nhóm sự cố (Điện, Nước, Mạng/IT, …) |
| GET | `/api/severities` | Mức nghiêm trọng + SLA (giờ) |

## Sự cố

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/incidents` | Phân trang + filter: `branchId, categoryId, severityId, status, deadline(=ok/soon/overdue), q, page, pageSize` |
| GET | `/api/incidents/{id}` | Chi tiết |
| POST | `/api/incidents` | Tạo — **tự kiểm tra trùng lặp**, trả về `{incident, similarIncidents[], duplicateGroup}` |
| PUT | `/api/incidents/{id}` | Cập nhật `status, assignee, resolutionNote, severityId` (đổi SLA khi đổi mức độ) |

Trạng thái sự cố: `new → processing → resolved → closed`.
Trạng thái hạn: `ok / soon (≤24h) / overdue / done` — deadline = ghi nhận + SLA mức độ.

## Trùng lặp

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/duplicates?status=pending` | Nhóm nghi ngờ trùng (kèm danh sách thành viên, sự cố gốc, điểm tương đồng) |
| POST | `/api/duplicates/{id}/confirm` | `{isDuplicate}` — gộp (đóng sự cố trùng, tham chiếu sự cố gốc) hoặc loại trừ |

Thuật toán: rule filter (cùng chi nhánh/nhóm + cửa sổ 30 ngày) → chấm điểm
`0.65*cosine(TF-IDF) + 0.35*Dice(bigram)` ≥ ngưỡng (mặc định 0.52) → tạo/thêm nhóm pending.
Interface `IEmbeddingService` cho phép thay bằng Azure OpenAI embedding.

## Upload Word

| Method | Endpoint | Mô tả |
|---|---|---|
| POST | `/api/uploads/word-parse` | multipart `file` + `branchId` → `{mode: table/paragraph, items[]}` (chưa lưu) |
| POST | `/api/uploads/confirm` | `{branchId, fileName, items[]}` → tạo hàng loạt + báo sự cố nghi trùng |

Parser đọc `word/document.xml` trực tiếp (zip + XML), hỗ trợ bảng có header
("Nội dung sự cố/Thời gian/Ghi chú"…) và đoạn văn tự do đánh số. Có đoán
nhóm/mức độ theo từ khóa tiếng Việt. **Luôn có bước hiệu đính ở UI trước khi lưu.**

## Báo cáo

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/reports/export?type=all` | Danh sách tổng hợp (filter `branchId, from, to`) |
| GET | `/api/reports/export?type=overdue` | Sự cố quá hạn |
| GET | `/api/reports/export?type=duplicates` | Nhóm trùng lặp |
| GET | `/api/reports/export?type=branch-summary` | Tổng hợp theo chi nhánh |

Trả về file `.xlsx` (ClosedXML trong .NET / exceljs trong preview).

## Dashboard

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/dashboard/summary` | Tổng số liệu, quá hạn, sắp tới hạn, nhóm trùng chờ, top chi nhánh, sự cố mới nhất |

## Phân quyền (role)

| Role | Phạm vi |
|---|---|
| `admin` | Toàn quyền, mọi chi nhánh |
| `ops` | Xem toàn chuỗi, xác nhận trùng, báo cáo |
| `branch` | Chỉ chi nhánh của mình (branchId khóa theo tài khoản) |

## Tài khoản demo

`admin/admin123` · `ops/ops123` · `cn001/cn123` · `ql001/ql123`
