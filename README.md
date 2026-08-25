# a25-problem-web

Hệ thống quản lý **sự cố giao ban** cho chuỗi khách sạn (~100 chi nhánh):

- Nhập sự cố qua **form** hoặc **upload file Word** (đọc & trích xuất bằng parser/AI, có bước xác nhận).
- Tự động **phát hiện sự cố trùng lặp** (rule + TF-IDF/embedding AI, nhóm chờ xác nhận gộp).
- **Cảnh báo quá hạn** theo SLA từng mức nghiêm trọng (🟢 trong hạn / 🟡 sắp tới hạn / 🔴 quá hạn).
- **Xuất báo cáo Excel**: danh sách tổng hợp, sự cố quá hạn, nhóm trùng lặp, tổng hợp theo chi nhánh.

**Stack chính thức:** Backend **.NET 8 Web API** (EF Core, JWT, ClosedXML) · Frontend **Angular 19** · AI (interface `IEmbeddingService` — local engine hoặc Azure OpenAI).

## Cấu trúc repository

```
├── docs/                       # Tài liệu yêu cầu & thiết kế
│   └── 01-y-tuong-va-yeu-cau.md
├── src/
│   ├── A25.Problem.sln         # Solution .NET
│   ├── A25.Problem.Api/        # Backend .NET 8 (production)
│   └── A25.Problem.Web/        # Frontend Angular 19
├── preview-api/                # Runtime demo sandbox (Node) — CÙNG API contract với .NET
└── run-preview.sh              # Chạy nhanh preview (API + Web)
```

## Chạy backend .NET (triển khai thật)

```bash
cd src/A25.Problem.Api
dotnet restore
dotnet run        # API tại :5000 + Swagger tại /swagger
```

- DB mặc định **SQLite** (`a25-problem.db`, tự tạo + tự seed 100 chi nhánh lần đầu).
  Đổi connection string trong `appsettings.json` khi dùng SQL Server/PostgreSQL.
- Frontend: `cd src/A25.Problem.Web && npm install && npx ng serve` — proxy `/api` → backend
  (`proxy.conf.json`).

## Chạy preview trong sandbox (không cần .NET)

```bash
./run-preview.sh
```

Hoặc thủ công:

```bash
cd preview-api && npm install && npm start                    # API  :3000
cd src/A25.Problem.Web && npm install && npx ng serve --host 0.0.0.0   # Web  :4200
```

> `preview-api` là runtime Node triển khai **đúng API contract** của backend .NET để demo
> nghiệp vụ trong môi trường chưa cài được .NET SDK. Logic trùng lặp/quá hạn/đọc Word/xuất
> Excel tương đương 1-1 với `src/A25.Problem.Api`.

## Tài khoản demo

| Username | Mật khẩu | Vai trò |
|---|---|---|
| `admin` | `admin123` | Quản trị hệ thống |
| `ops` | `ops123` | Phòng Vận hành (hội sở) |
| `cn001` | `cn123` | Lễ tân Chi nhánh 001 |
| `ql001` | `ql123` | Quản lý Chi nhánh 001 |

## Luồng nghiệp vụ chính

1. **Nhập form** → hệ thống kiểm tra trùng ngay khi lưu → hiện cảnh báo + tạo nhóm trùng (nếu có).
2. **Upload Word (.docx)** → parser đọc bảng/đoạn văn → màn hình **preview & hiệu đính** → xác nhận lưu hàng loạt (kèm kiểm tra trùng).
3. **Trùng lặp** → trang danh sách nhóm chờ xác nhận → *Gộp về sự cố gốc* hoặc *Không trùng*.
4. **Quá hạn** → deadline = ghi nhận + SLA (Khẩn cấp 4h, Cao 24h, TB 72h, Thấp 168h) → filter 🔴/🟡 và xuất Excel.
5. **Xuất Excel** → 4 loại báo cáo, đúng bộ lọc hiện tại.

## Tài liệu liên quan

- [Ý tưởng & yêu cầu triển khai](docs/01-y-tuong-va-yeu-cau.md) — phân tích nghiệp vụ, kiến trúc, mô hình dữ liệu, lộ trình.
