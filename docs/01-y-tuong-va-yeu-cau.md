# HỆ THỐNG QUẢN LÝ SỰ CỐ GIAO BAN — ĐỀ XUẤT Ý TƯỞNG & YÊU CẦU TRIỂN KHAI

> Phiên bản: 0.1 (draft) · Ngày: 25/08/2026
> Stack: Backend **.NET 8 Web API** · Frontend **Angular 17+** · **AI model** nhận diện trùng lặp

---

## 1. Bối cảnh & bài toán

- Chuỗi khách sạn ~**100 chi nhánh**, hằng ngày/ca các chi nhánh ghi nhận **sự cố giao ban**
  (hỏng hóc thiết bị, điện nước, mạng, ANTT, PCCC, phản ánh khách hàng…).
- Hiện trạng phổ biến: sự cố ghi trong **file Word** (báo cáo giao ban ca/ngày), gửi thủ công;
  hội sở khó tổng hợp → **trùng lặp không phát hiện được**, sự cố **quá hạn xử lý** bị bỏ sót.
- Mục tiêu của hệ thống:
  1. **Tập trung hóa** dữ liệu sự cố: nhập trực tiếp qua form HOẶC upload file Word.
  2. **Tự động phát hiện sự cố trùng lặp** (cùng một sự cố được báo nhiều lần/nhiều chi nhánh).
  3. **Cảnh báo quá hạn** xử lý theo SLA từng mức nghiêm trọng.
  4. **Xuất báo cáo Excel** phục vụ họp giao ban & báo cáo định kỳ.
  5. Deploy cho người dùng nội bộ sử dụng ngay sau khi xây dựng.

---

## 2. Đối tượng sử dụng (Actors)

| Vai trò | Mô tả | Quyền chính |
|---|---|---|
| Nhân viên chi nhánh / Lễ tân | Người ghi nhận sự cố hằng ca/ngày | Tạo sự cố (form), upload file Word của chi nhánh mình |
| Quản lý chi nhánh | Kiểm soát sự cố của chi nhánh | Xem/sửa/duyệt sự cố chi nhánh mình, xác nhận trùng lặp |
| Phòng vận hành / Hội sở | Theo dõi toàn chuỗi | Xem tất cả, lọc/báo cáo, xuất Excel, xử lý gộp trùng |
| Quản trị hệ thống (Admin) | Quản trị cấu hình | Chi nhánh, tài khoản, phân quyền, danh mục, SLA, ngưỡng trùng |

---

## 3. Yêu cầu chức năng

### 3.1. Nhập sự cố bằng FORM

Bộ trường dữ liệu sự cố đề xuất (chuẩn hóa):

| Nhóm | Trường |
|---|---|
| Định danh | Mã sự cố (tự sinh), chi nhánh (100 chi nhánh, chọn từ danh mục), ca làm việc/người ghi nhận |
| Nội dung | Tiêu đề sự cố, mô tả chi tiết, nhóm sự cố (Điện/Nước/Mạng-IT/Thiết bị/PCCC/ANTT/Khác), mức nghiêm trọng (Thấp/Trung bình/Cao/Khẩn cấp) |
| Thời gian | Thời điểm xảy ra, thời điểm ghi nhận |
| Xử lý | Trạng thái (Mới → Đang xử lý → Đã xử lý → Đã xác nhận đóng), người phụ trách, **hạn xử lý (deadline)**, ghi chú xử lý |
| Đính kèm | Ảnh, file liên quan |

Yêu cầu UX:
- Validate bắt buộc: chi nhánh, tiêu đề, nhóm, mức nghiêm trọng, thời điểm xảy ra.
- Sau khi lưu → hệ thống **ngay lập tức chạy kiểm tra trùng** với các sự cố hiện có
  (xem mục 3.3) và hiển thị cảnh báo "Có N sự cố tương tự" nếu có.

### 3.2. Upload file Word (.docx)

Hai kịch bản cần hỗ trợ:

**Kịch bản A — File theo mẫu chuẩn (template thống nhất toàn chuỗi):**
- Hệ thống đọc cấu trúc file (heading/đoạn/bảng) bằng thư viện **OpenXML SDK / NPOI**.
- Mapping các ô/trường trong bảng mẫu → trường sự cố.
- Một file có thể chứa **nhiều sự cố** (bảng nhiều dòng) → tạo hàng loạt.

**Kịch bản B — File tự do / mẫu khác nhau giữa các chi nhánh:**
- Dùng **LLM (AI) trích xuất thông tin** (Information Extraction): đưa nội dung text
  của file vào model, yêu cầu trả về JSON các sự cố (tiêu đề, mô tả, thời gian, nhóm…).
- **Human-in-the-loop (bắt buộc):** hệ thống hiển thị màn hình *preview & hiệu đính* —
  người dùng xem kết quả AI đọc được, sửa lại nếu sai, rồi mới xác nhận lưu.
- Lưu vết: file gốc + kết quả trích xuất + người xác nhận (audit).

Yêu cầu thêm:
- Giới hạn dung lượng/định dạng (`.docx`, có thể mở rộng `.doc`, `.xlsx` ở pha 2).
- Upload có thanh tiến trình, xử lý bất đồng bộ (background job) nếu file lớn/nhiều sự cố.
- Nhật ký upload: chi nhánh, người upload, số sự cố trích xuất được, số lỗi.

### 3.3. Phát hiện sự cố TRÙNG LẶP (AI)

Chiến lược 2 tầng (kết hợp rule + AI semantic):

**Tầng 1 — Rule-based (lọc nhanh, giảm chi phí):**
- Cùng chi nhánh + cùng nhóm sự cố + thời gian xảy ra gần nhau (cửa sổ thời gian cấu hình được, ví dụ ±7 ngày).
- Trùng từ khóa quan trọng trong tiêu đề (tokenize tiếng Việt, bỏ stopword).

**Tầng 2 — AI Semantic Similarity:**
- Chuyển `tiêu đề + mô tả` thành vector bằng **embedding model** hỗ trợ tốt tiếng Việt:
  - Phương án cloud: **Azure OpenAI `text-embedding-3-small/large`** (khuyến nghị nếu được phép dùng cloud).
  - Phương án on-premise (dữ liệu nội bộ): **bge-m3 / paraphrase-multilingual** chạy trong
    microservice Python (FastAPI + sentence-transformers), hoặc PhoBERT-based.
- Tính **cosine similarity**; ≥ ngưỡng (mặc định ~**0.85**, cấu hình được) → nghi ngờ trùng.
- **Nhóm trùng (DuplicateGroup):** các sự cố nghi ngờ trùng được gom thành 1 nhóm,
  hiển thị trên màn hình chuyên dụng để người dùng **xác nhận**: *Trùng (gộp)* hoặc *Không trùng*.
- Kết quả xác nhận được lưu lại → làm dữ liệu hiệu chỉnh ngưỡng / đánh giá model sau này.
- Với sự cố mới nhập: hệ thống so khớp ngay và cảnh báo tại chỗ (mục 3.1).

### 3.4. Phát hiện QUÁ HẠN

- Mỗi mức nghiêm trọng có **SLA cấu hình được** (ví dụ: Khẩn cấp 4h, Cao 24h, Trung bình 72h, Thấp 7 ngày)
  → `deadline = thời điểm ghi nhận + SLA`.
- Hệ thống đánh dấu tự động (job chạy định kỳ mỗi 15–30 phút + tính lại realtime khi mở danh sách):
  - 🟢 Trong hạn
  - 🟡 **Sắp tới hạn** (còn < X giờ, X cấu hình được, mặc định 24h)
  - 🔴 **Quá hạn**
- Danh sách sự cố có filter riêng "Quá hạn / Sắp tới hạn", sắp xếp theo mức độ trễ.
- Dashboard hiển thị số quá hạn theo chi nhánh / nhóm sự cố.
- *(Pha 2)* Gửi cảnh báo: email nội bộ / Telegram / Zalo OA cho người phụ trách khi sắp/quá hạn.

### 3.5. Xuất Excel

- Dùng **EPPlus hoặc ClosedXML** ở backend để sinh file `.xlsx`.
- Các mẫu báo cáo tối thiểu:
  1. Danh sách sự cố tổng hợp (lọc theo khoảng thời gian, chi nhánh, nhóm, trạng thái).
  2. Danh sách sự cố **quá hạn**.
  3. Danh sách **nhóm trùng lặp** (kèm sự cố gốc & sự cố trùng).
  4. Tổng hợp theo chi nhánh (số sự cố mới/đã xử lý/quá hạn) — phục vụ họp giao ban.
- Format bám mẫu báo cáo hiện tại của khách hàng (cần lấy mẫu thật để dựng template).
- Xuất dữ liệu nào phải đúng filter đang áp trên màn hình ("Xuất theo bộ lọc hiện tại").

### 3.6. Dashboard & báo cáo nhanh

- Thẻ số liệu: tổng sự cố mới, đang xử lý, quá hạn, sắp tới hạn, số nhóm trùng chờ xác nhận.
- Biểu đồ: sự cố theo nhóm, theo chi nhánh (top 10 chi nhánh nhiều sự cố nhất), xu hướng theo ngày/tuần.
- *(Có thể đưa một phần xuống pha 2 nếu cần thu hẹp MVP.)*

### 3.7. Quản trị hệ thống

- Quản lý **100 chi nhánh** (mã, tên, khu vực, trạng thái hoạt động).
- Tài khoản & phân quyền theo vai trò (Role-based, có thể giới hạn theo chi nhánh).
- Danh mục: nhóm sự cố, mức nghiêm trọng, SLA theo mức, ngưỡng trùng lặp AI.
- Audit log: ai tạo/sửa/xóa/gộp sự cố nào, lúc nào.

---

## 4. Kiến trúc kỹ thuật đề xuất

```mermaid
flowchart LR
    subgraph Client
      A[Angular 17 SPA<br/>PrimeNG / Angular Material]
    end

    subgraph Server["Máy chủ ứng dụng"]
      B[.NET 8 Web API<br/>Clean Architecture]
      J[Hangfire<br/>Background Jobs:<br/>xử lý file, quét quá hạn,<br/>tính trùng lặp]
      P[Python AI Service<br/>FastAPI - tùy chọn<br/>embedding on-premise]
    end

    subgraph Data
      D[(SQL Server /<br/>PostgreSQL)]
      F[File Storage<br/>file Word, ảnh đính kèm]
      V[(Vector store /<br/>bảng lưu embedding)]
    end

    subgraph AI["Dịch vụ AI (cloud)"]
      E[Azure OpenAI /<br/>embedding API + LLM]
    end

    A -->|REST/JSON + JWT| B
    B --> J
    B --> D
    B --> F
    J --> P
    J --> E
    B --> E
    P --> V
    J --> V
```

### 4.1. Backend — .NET 8 Web API
- Kiến trúc **Clean Architecture** (Domain / Application / Infrastructure / API).
- **EF Core** + SQL Server (hoặc PostgreSQL nếu muốn giảm chi phí license).
- **Hangfire** cho background jobs: xử lý file Word upload, quét quá hạn, tính lại embedding.
- Đọc/ghi file Office: **OpenXML SDK** hoặc **NPOI**; xuất Excel: **EPPlus/ClosedXML**.
- Xác thực: **JWT** (access + refresh token); phân quyền theo role + phạm vi chi nhánh.
- Logging: **Serilog** (file + optional Seq); Health-check endpoint.

### 4.2. Frontend — Angular 17+
- Standalone components, lazy loading modules.
- UI kit: **PrimeNG** (hoặc Angular Material) — table mạnh (filter/sort/paging), form tốt.
- Màn hình chính:
  1. Đăng nhập
  2. Danh sách sự cố (filter, phân trang, badge trạng thái/quá hạn)
  3. Form thêm/sửa sự cố (+ cảnh báo trùng ngay khi nhập)
  4. Upload Word → màn hình **preview & hiệu đính kết quả trích xuất**
  5. Xử lý nhóm trùng lặp (duyệt gộp)
  6. Dashboard
  7. Quản trị (chi nhánh, tài khoản, danh mục, cấu hình SLA/ngưỡng)
- Gọi API bằng relative URL, có interceptor gắn token & xử lý lỗi chuẩn.

### 4.3. Tích hợp AI
| Bài toán | Giải pháp | Ghi chú |
|---|---|---|
| Nhận diện trùng lặp | Embedding + cosine similarity | Azure OpenAI hoặc model on-prem; ngưỡng cấu hình được |
| Trích xuất sự cố từ Word tự do | LLM (GPT-4o-mini hoặc tương đương), prompt trả JSON có schema | Bắt buộc người dùng xác nhận trước khi lưu |
| Lưu embedding | Cột vector trong DB (SQL Server 2025 có vector type) hoặc bảng riêng/`pgvector` | Phục vụ so khớp nhanh khi dữ liệu lớn |

- Thiết kế **interface trừu tượng** cho AI provider để dễ đổi (cloud ↔ on-prem).
- Không gửi dữ liệu nhạy cảm ra ngoài nếu khách hàng cấm cloud → dùng phương án on-prem.

### 4.4. Mô hình dữ liệu (các bảng chính)

```
Branch          (Id, Code, Name, Region, IsActive)
User            (Id, Username, PasswordHash, FullName, RoleId, BranchId?, IsActive)
Category        (Id, Name)                     -- nhóm sự cố
SeverityLevel   (Id, Name, SlaHours)           -- mức nghiêm trọng + SLA
Incident        (Id, Code, BranchId, CategoryId, SeverityId, Title, Description,
                 OccurredAt, ReportedAt, DeadlineAt, Status, Assignee, CreatedById,
                 EmbeddingVector, SourceType [Form|WordUpload], SourceFileId?, ...)
IncidentFile    (Id, FileName, StoredPath, UploadedById, BranchId, UploadedAt, ParseStatus)
ExtractionItem  (Id, IncidentFileId, RawJson, IsConfirmed, IncidentId?)  -- bản nháp từ AI
DuplicateGroup  (Id, MasterIncidentId, Similarity, Status [Pending|Confirmed|Rejected], ConfirmedById)
DuplicatePair   (Id, GroupId, IncidentId, SimilarityScore)
IncidentHistory (Id, IncidentId, Action, OldValue, NewValue, UserId, At)  -- audit
AuditLog        (Id, UserId, Action, Entity, EntityId, At, Detail)
Setting         (Key, Value)                   -- ngưỡng trùng, giờ cảnh báo sắp tới hạn...
```

---

## 5. Yêu cầu phi chức năng

| Hạng mục | Yêu cầu |
|---|---|
| Hiệu năng | Danh sách ≤ 2s với ~50k sự cố; kiểm tra trùng khi nhập ≤ 3s; upload+trích xuất file ≤ 30s (async nếu hơn) |
| Bảo mật | HTTPS bắt buộc; mật khẩu băm (BCrypt/Argon2); phân quyền theo chi nhánh; chống upload file giả mạo (validate magic bytes); audit log |
| Sẵn sàng | Hoạt động giờ hành chính + ca đêm; uptime mục tiêu 99%; có kế hoạch backup DB hằng ngày + file hằng tuần |
| Khả năng mở rộng | 100 chi nhánh ≈ vài trăm user đồng thời thấp — 1 server là đủ, thiết kế stateless để scale ngang khi cần |
| Ngôn ngữ | Giao diện **tiếng Việt** (có thể kèm tiếng Anh) |

---

## 6. Yêu cầu DEPLOY (để đưa cho người dùng vào dùng)

### 6.1. Môi trường
1. **DEV** — cho đội phát triển.
2. **UAT/TEST** — cho khách hàng kiểm thử với dữ liệu thật (rất quan trọng để hiệu chỉnh ngưỡng trùng + mẫu Word).
3. **PROD** — môi trường chính thức.

### 6.2. Hạ tầng (2 phương án)

| Phương án | Mô tả | Phù hợp khi |
|---|---|---|
| **A. Cloud (khuyến nghị)** | Azure VM/App Service + Azure SQL + Blob Storage; hoặc VPS trong nước (Viettel/VNPT/FPT) + Docker | Muốn triển khai nhanh, backup dễ, AI cloud sẵn |
| **B. On-premise** | Server vật lý/VM tại trung tâm dữ liệu của khách: Docker Compose (API + Angular + DB + Python AI) | Bắt buộc dữ liệu nội bộ, không ra internet |

Cấu hình tham khảo PROD (quy mô ~100 chi nhánh):
- App server: 4 vCPU / 8GB RAM (chạy API + job).
- DB server: 4 vCPU / 8GB RAM / SSD 200GB.
- Nếu AI on-prem: thêm 8GB RAM (hoặc GPU nếu muốn nhanh) — hoặc thuê API để khỏi lo.

### 6.3. Hạng mục triển khai bắt buộc
- [ ] Tên miền nội bộ + **chứng chỉ HTTPS**.
- [ ] Reverse proxy (Nginx/IIS) → Angular static + API (cùng origin để tránh CORS, dùng relative URL).
- [ ] **CI/CD**: GitHub Actions hoặc Azure DevOps — build Angular → nhúng vào wwwroot của .NET hoặc tách riêng; publish .NET; chạy migration DB tự động.
- [ ] Migration EF Core + **seed data**: danh sách 100 chi nhánh, tài khoản admin, danh mục nhóm sự cố, mức SLA mặc định.
- [ ] Cơ chế **tạo tài khoản hàng loạt** cho 100 chi nhánh (import Excel hoặc màn hình admin) + đổi mật khẩu lần đầu.
- [ ] Backup DB tự động hằng ngày, giữ ≥ 30 ngày; diễn thử restore.
- [ ] Monitoring cơ bản: health-check endpoint + log tập trung + cảnh báo khi dịch vụ chết.
- [ ] Tài liệu: **Hướng dẫn sử dụng** (cho chi nhánh & hội sở), **Hướng dẫn quản trị**, **Quy trình vận hành/backup**.
- [ ] Kế hoạch **đào tạo/pilot**: chọn 5–10 chi nhánh dùng thử 2 tuần trước khi roll-out toàn chuỗi.

---

## 7. Lộ trình đề xuất

| Pha | Nội dung | Thời lượng ước tính |
|---|---|---|
| **Pha 1 — MVP** | Form nhập sự cố; upload Word theo **mẫu chuẩn**; phát hiện trùng (rule + embedding); cảnh báo quá hạn theo SLA; xuất Excel (danh sách + quá hạn + trùng); quản trị chi nhánh/tài khoản/danh mục; deploy UAT | 4–6 tuần |
| **Pha 2** | AI trích xuất Word tự do; dashboard; xác nhận nhóm trùng chuyên dụng; hiệu chỉnh ngưỡng theo dữ liệu thật; import dữ liệu lịch sử | 3–4 tuần |
| **Pha 3** *(tùy chọn)* | Cảnh báo email/Telegram/Zalo OA; báo cáo nâng cao; mobile responsive/PWA; mở rộng đọc `.xls/.pdf` | 2–4 tuần |

---

## 8. Câu hỏi cần làm rõ với khách hàng / nội bộ

1. **File Word hiện tại**: xin 3–5 file mẫu thật của các chi nhánh. Có template thống nhất không
   hay mỗi chi nhánh một kiểu? Sự cố nằm trong bảng hay đoạn văn tự do?
2. **Tiêu chí "trùng lặp" theo nghiệp vụ**: cùng sự cố trong cùng chi nhánh? Hay cùng loại
   sự cố giữa các chi nhánh cũng tính? Cửa sổ thời gian bao lâu thì coi là trùng?
3. **Quy tắc quá hạn**: SLA cho từng mức nghiêm trọng là bao nhiêu giờ/ngày? Ai là "người phụ
   trách" nhận cảnh báo quá hạn?
4. **Mẫu Excel đầu ra**: xin file báo cáo Excel hiện đang dùng để xuất đúng format.
5. **Triển khai ở đâu**: cloud công khai, cloud thuê trong nước, hay server nội bộ khách hàng?
   Có cho phép gọi API AI ra ngoài (Azure OpenAI) không?
6. **Tài khoản**: đăng nhập độc lập hay tích hợp hệ thống có sẵn (AD/LDAP)? Ai cấp tài khoản cho 100 chi nhánh?
7. **Dữ liệu lịch sử**: có cần import sự cố cũ (từ file Excel/Word cũ) vào hệ thống không?
8. Ngân sách hạ tầng & AI hằng tháng dự kiến (ảnh hưởng chọn cloud API vs on-prem).

---

## 9. Rủi ro & cách giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| File Word mỗi chi nhánh một kiểu → trích xuất sai | Bắt buộc human-in-the-loop (preview & sửa trước khi lưu); ưu tiên chuẩn hóa template toàn chuỗi |
| Ngưỡng trùng AI quá chặt → sót trùng; quá lỏng → báo nhầm | Màn hình xác nhận trùng + lưu kết quả xác nhận để hiệu chỉnh; chạy pilot đo precision/recall trên dữ liệu thật |
| Chi phí AI cloud tăng | Tầng rule-based lọc trước, chỉ embed các cặp ứng viên; cache embedding, không tính lại khi không đổi nội dung |
| Người dùng chi nhánh không chịu dùng | UI đơn giản (3 màn hình cốt lõi), đào tạo pilot, hỗ trợ upload file thay vì bắt nhập tay |
