# preview-api — runtime demo trong sandbox

Đây là **preview runtime** (Node.js/Express) chạy được ngay trong môi trường sandbox,
triển khai **đúng API contract** của backend .NET chính thức tại `../src/A25.Problem.Api`.

Mục đích: xem trước toàn bộ nghiệp vụ (nhập form, upload Word, phát hiện trùng lặp,
quá hạn, xuất Excel) mà không cần cài .NET SDK. Khi triển khai thật, dùng backend .NET.

## Chạy

```bash
npm install
npm start          # http://0.0.0.0:3000
```

Dữ liệu lưu trong `data.json` (tự seed 100 chi nhánh + sự cố mẫu lần đầu).
Xóa `data.json` để seed lại.

## Tài khoản demo

| Username | Mật khẩu | Vai trò |
|---|---|---|
| admin | admin123 | Quản trị hệ thống |
| ops | ops123 | Phòng Vận hành (hội sở) |
| cn001 | cn123 | Lễ tân Chi nhánh 001 |
| ql001 | ql123 | Quản lý Chi nhánh 001 |

## File Word mẫu

Tạo file `.docx` mẫu (dạng bảng giao ban) để kiểm thử upload:

```bash
node make-sample-docx.mjs sample-giao-ban.docx
```
