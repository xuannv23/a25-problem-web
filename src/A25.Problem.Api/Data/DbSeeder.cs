using Microsoft.EntityFrameworkCore;
using A25.Problem.Api.Domain;
using A25.Problem.Api.Services;

namespace A25.Problem.Api.Data;

/// <summary>Seed dữ liệu ban đầu: 100 chi nhánh, danh mục, tài khoản, sự cố mẫu.</summary>
public static class DbSeeder
{
    private static readonly string[] Regions =
        { "Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Quảng Ninh", "Nha Trang", "Vũng Tàu", "Huế", "Đà Lạt", "Cần Thơ" };

    private static readonly string[] Streets =
        { "Nguyễn Du", "Lê Duẩn", "Trần Hưng Đạo", "Lý Thường Kiệt", "Bà Triệu", "Hàng Bông", "Cầu Gỗ", "Mã Mây", "Giảng Võ", "Kim Mã",
          "Nguyễn Chí Thanh", "Láng Hạ", "Thái Hà", "Giải Phóng", "Lê Thánh Tông", "Ngô Quyền", "Phan Chu Trinh", "Đinh Tiên Hoàng", "Hàng Gai", "Tống Duy Tân" };

    public static async Task SeedAsync(AppDbContext db)
    {
        if (await db.Branches.AnyAsync()) return;

        // ---- Chi nhánh (100) ----
        for (var i = 1; i <= 100; i++)
        {
            db.Branches.Add(new Branch
            {
                Id = i,
                Code = $"CN{i:000}",
                Name = $"A25 Hotel {Streets[((i - 1) / Regions.Length) % Streets.Length]} {((i - 1) % 5) + 1}",
                Region = Regions[(i - 1) % Regions.Length],
                IsActive = true,
            });
        }

        // ---- Danh mục ----
        db.Categories.AddRange(
            new Category { Id = 1, Name = "Điện" },
            new Category { Id = 2, Name = "Nước" },
            new Category { Id = 3, Name = "Mạng / IT" },
            new Category { Id = 4, Name = "Thiết bị phòng" },
            new Category { Id = 5, Name = "PCCC / ANTT" },
            new Category { Id = 6, Name = "Thái độ / Dịch vụ" },
            new Category { Id = 7, Name = "Khác" });

        db.Severities.AddRange(
            new SeverityLevel { Id = 1, Name = "Khẩn cấp", SlaHours = 4 },
            new SeverityLevel { Id = 2, Name = "Cao", SlaHours = 24 },
            new SeverityLevel { Id = 3, Name = "Trung bình", SlaHours = 72 },
            new SeverityLevel { Id = 4, Name = "Thấp", SlaHours = 168 });

        // ---- Tài khoản ----
        db.Users.AddRange(
            new User { Id = 1, Username = "admin", FullName = "Quản trị hệ thống", PasswordHash = PasswordHasher.Hash("admin123"), Role = UserRole.Admin },
            new User { Id = 2, Username = "ops", FullName = "Phòng Vận hành", PasswordHash = PasswordHasher.Hash("ops123"), Role = UserRole.Ops },
            new User { Id = 3, Username = "cn001", FullName = "Lễ tân Chi nhánh 001", PasswordHash = PasswordHasher.Hash("cn123"), Role = UserRole.Branch, BranchId = 1 },
            new User { Id = 4, Username = "cn002", FullName = "Lễ tân Chi nhánh 002", PasswordHash = PasswordHasher.Hash("cn123"), Role = UserRole.Branch, BranchId = 2 },
            new User { Id = 5, Username = "ql001", FullName = "Quản lý Chi nhánh 001", PasswordHash = PasswordHasher.Hash("ql123"), Role = UserRole.Branch, BranchId = 1 });

        // ---- Sự cố mẫu ----
        var now = DateTime.UtcNow;
        Incident Make(int id, int branchId, int categoryId, int severityId, string title, string description,
            double hoursAgo, IncidentStatus status, int slaHours,
            string assignee = "", string note = "", IncidentSource source = IncidentSource.Form,
            string? fileName = null, double? resolvedHoursAgo = null, int? dupGroup = null)
        {
            var reported = now.AddHours(-hoursAgo);
            return new Incident
            {
                Id = id,
                Code = $"SC-{id:00000}",
                BranchId = branchId,
                CategoryId = categoryId,
                SeverityId = severityId,
                Title = title,
                Description = description,
                OccurredAt = reported.AddHours(-1),
                ReportedAt = reported,
                DeadlineAt = reported.AddHours(slaHours),
                Status = status,
                Assignee = assignee,
                ResolutionNote = note,
                ResolvedAt = resolvedHoursAgo is double h ? now.AddHours(-h) : null,
                SourceType = source,
                SourceFileName = fileName,
                CreatedById = 3,
                CreatedAt = reported,
                DuplicateGroupId = dupGroup,
            };
        }

        db.Incidents.AddRange(
            // Nhóm trùng lặp #1 (chờ xác nhận): rò rỉ nước phòng 302 — CN1
            Make(1, 1, 2, 2, "Rò rỉ nước nhà vệ sinh phòng 302", "Nước rò từ đường ống nhà vệ sinh phòng 302 chảy xuống trần phòng 202, đã khóa van tạm thời.", 30, IncidentStatus.Processing, 24, "Nguyễn Văn Bảo trì", dupGroup: 1),
            Make(2, 1, 2, 2, "Nhà vệ sinh phòng 302 bị rò nước xuống tầng dưới", "Khách phản ánh trần phòng 202 bị thấm nước, nghi do nhà vệ sinh phòng 302 rò rỉ.", 6, IncidentStatus.New, 24, source: IncidentSource.WordUpload, fileName: "bao-cao-giao-ban-cn001.docx", dupGroup: 1),
            // Nhóm trùng lặp #2 (chờ xác nhận): mất mạng internet — CN3
            Make(3, 3, 3, 2, "Mất kết nối internet toàn bộ tầng 5", "Tầng 5 không truy cập được wifi, modem tầng 5 đèn LOS đỏ, đã gọi nhà mạng.", 50, IncidentStatus.Processing, 24, "IT hội sở", dupGroup: 2),
            Make(4, 3, 3, 3, "Khách phàn nàn wifi tầng 5 không vào được mạng", "Nhiều khách phản ánh không kết nối được wifi tầng 5 từ đêm qua.", 20, IncidentStatus.New, 72, dupGroup: 2),
            // Sự cố quá hạn
            Make(5, 2, 1, 1, "Chập điện tủ điện tầng 3, nhảy aptomat liên tục", "Tủ điện tầng 3 nhảy aptomat 3 lần trong đêm, nghi chập đường dây ổ cắm hành lang. Cần xử lý khẩn cấp.", 40, IncidentStatus.Processing, 4, "Trần Thị Điện"),
            Make(6, 4, 4, 2, "Điều hòa phòng 501 không mát", "Khách phản ánh điều hòa phòng 501 không lạnh, đã vệ sinh lưới lọc nhưng không cải thiện.", 120, IncidentStatus.New, 24),
            Make(7, 5, 2, 3, "Máy nước nóng phòng 205 không hoạt động", "Máy nước nóng phòng 205 bật không lên đèn, khách không có nước nóng.", 90, IncidentStatus.Processing, 72, "Bảo trì ca sáng"),
            // Sự cố sắp tới hạn
            Make(8, 6, 5, 1, "Đầu báo khói tầng 7 báo giả liên tục", "Đầu báo khói khu vực hành lang tầng 7 kêu 2 lần dù không có cháy, cần kiểm tra khẩn.", 2, IncidentStatus.New, 4),
            Make(9, 7, 6, 3, "Khách phản ánh nhân viên ca đêm thiếu nhiệt tình", "Khách phòng 408 phản ánh lễ tân ca đêm hỗ trợ chậm khi đổi phòng.", 55, IncidentStatus.Processing, 72, "Quản lý chi nhánh"),
            // Đã xử lý / đóng
            Make(10, 1, 4, 3, "Tivi phòng 604 không lên hình", "Tivi phòng 604 có tiếng không có hình, đã thay cáp HDMI và kiểm tra nguồn.", 70, IncidentStatus.Closed, 72, note: "Thay cáp HDMI, hoạt động bình thường.", resolvedHoursAgo: 50),
            Make(11, 8, 1, 3, "Đèn hành lang tầng 2 nhấp nháy", "Đèn led hành lang tầng 2 nhấp nháy khó chịu, đã thay bóng mới.", 100, IncidentStatus.Closed, 72, note: "Thay bóng led mới.", resolvedHoursAgo: 80),
            Make(12, 9, 3, 4, "Máy in lễ tân kẹt giấy thường xuyên", "Máy in hóa đơn lễ tân hay kẹt giấy, đã vệ sinh trục cuốn.", 140, IncidentStatus.Resolved, 168, note: "Vệ sinh trục cuốn, theo dõi thêm.", resolvedHoursAgo: 30),
            Make(13, 10, 2, 3, "Áp lực nước yếu tầng 6", "Nước tầng 6 chảy yếu vào giờ cao điểm sáng, nghi bơm tăng áp chưa chạy đủ.", 26, IncidentStatus.Processing, 72, "Bảo trì"),
            Make(14, 2, 4, 3, "Khóa từ phòng 310 chập chờn", "Khóa từ phòng 310 lúc nhận lúc không, đã thay pin vẫn chưa ổn.", 12, IncidentStatus.New, 72),
            Make(15, 1, 6, 4, "Khách góp ý buffet sáng ít món", "Khách đoàn góp ý buffet sáng ít lựa chọn, chuyển bộ phận F&B ghi nhận.", 80, IncidentStatus.Closed, 168, note: "F&B bổ sung thực đơn.", resolvedHoursAgo: 60),
            Make(16, 3, 1, 2, "Mất điện cục bộ tầng 4 do quá tải", "Tầng 4 mất điện 15 phút do quá tải đường dây, đã tách bớt tải sang pha khác.", 34, IncidentStatus.Resolved, 24, note: "Cân pha lại tải tầng 4.", resolvedHoursAgo: 10),
            Make(17, 11, 5, 2, "Cửa thoát hiểm tầng 1 bị chặn bởi đồ đạc", "Kiểm tra nội bộ phát hiện cửa thoát hiểm tầng 1 bị chặn bởi thùng hàng, cần xử lý ngay.", 8, IncidentStatus.New, 24),
            Make(18, 12, 7, 4, "Thang máy số 2 kêu to khi chạy", "Thang máy số 2 có tiếng kêu bất thường từ hôm qua, đã đăng ký bảo trì.", 60, IncidentStatus.Processing, 168, "Hãng thang máy"),
            Make(19, 6, 2, 2, "Tắc đường ống thoát nước khu bếp", "Nước thoát chậm khu bếp, nghi tắc mỡ, đã gọi dịch vụ thông cống.", 15, IncidentStatus.Processing, 24, "Dịch vụ thông cống"),
            Make(20, 13, 4, 3, "Tủ lạnh mini phòng 702 không lạnh", "Tủ lạnh mini phòng 702 không lạnh, đã kiểm tra nguồn và thermostat.", 45, IncidentStatus.New, 72));

        db.DuplicateGroups.AddRange(
            new DuplicateGroup { Id = 1, MasterIncidentId = 1, Similarity = 0.91, Status = DuplicateGroupStatus.Pending, CreatedAt = now.AddHours(-5) },
            new DuplicateGroup { Id = 2, MasterIncidentId = 3, Similarity = 0.87, Status = DuplicateGroupStatus.Pending, CreatedAt = now.AddHours(-18) });

        db.Settings.AddRange(
            new Setting { Key = "duplicate.threshold", Value = "0.52" },
            new Setting { Key = "duplicate.timewindowdays", Value = "30" },
            new Setting { Key = "deadline.soonhours", Value = "24" });

        await db.SaveChangesAsync();
    }
}
