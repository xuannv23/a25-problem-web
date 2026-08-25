using System.ComponentModel.DataAnnotations;

namespace A25.Problem.Api.Domain;

public class Branch
{
    public int Id { get; set; }
    [MaxLength(16)] public string Code { get; set; } = "";
    [MaxLength(200)] public string Name { get; set; } = "";
    [MaxLength(100)] public string Region { get; set; } = "";
    public bool IsActive { get; set; } = true;
}

public class User
{
    public int Id { get; set; }
    [MaxLength(64)] public string Username { get; set; } = "";
    [MaxLength(200)] public string FullName { get; set; } = "";
    [MaxLength(256)] public string PasswordHash { get; set; } = "";
    public UserRole Role { get; set; }
    public int? BranchId { get; set; }
    public bool IsActive { get; set; } = true;
}

public class Category
{
    public int Id { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
}

public class SeverityLevel
{
    public int Id { get; set; }
    [MaxLength(100)] public string Name { get; set; } = "";
    /// <summary>Số giờ cho phép xử lý (SLA) kể từ khi ghi nhận.</summary>
    public int SlaHours { get; set; }
}

public class Incident
{
    public int Id { get; set; }
    [MaxLength(16)] public string Code { get; set; } = "";

    public int BranchId { get; set; }
    public Branch? Branch { get; set; }

    public int CategoryId { get; set; }
    public Category? Category { get; set; }

    public int SeverityId { get; set; }
    public SeverityLevel? Severity { get; set; }

    [MaxLength(200)] public string Title { get; set; } = "";
    [MaxLength(1000)] public string Description { get; set; } = "";

    public DateTime OccurredAt { get; set; }
    public DateTime ReportedAt { get; set; }
    /// <summary>Hạn xử lý = ReportedAt + SLA theo mức nghiêm trọng.</summary>
    public DateTime DeadlineAt { get; set; }

    public IncidentStatus Status { get; set; } = IncidentStatus.New;
    [MaxLength(200)] public string Assignee { get; set; } = "";
    [MaxLength(1000)] public string ResolutionNote { get; set; } = "";
    public DateTime? ResolvedAt { get; set; }

    public IncidentSource SourceType { get; set; } = IncidentSource.Form;
    [MaxLength(255)] public string? SourceFileName { get; set; }

    public int CreatedById { get; set; }
    public DateTime CreatedAt { get; set; }

    /// <summary>Nhóm trùng lặp hiện tại (nếu có).</summary>
    public int? DuplicateGroupId { get; set; }
}

public class DuplicateGroup
{
    public int Id { get; set; }
    public int MasterIncidentId { get; set; }
    /// <summary>Điểm tương đồng cao nhất trong nhóm (0..1).</summary>
    public double Similarity { get; set; }
    public DuplicateGroupStatus Status { get; set; } = DuplicateGroupStatus.Pending;
    public DateTime CreatedAt { get; set; }
    public int? ConfirmedById { get; set; }
    public DateTime? ConfirmedAt { get; set; }
}

public class UploadLog
{
    public int Id { get; set; }
    [MaxLength(255)] public string FileName { get; set; } = "";
    public int BranchId { get; set; }
    public int UploadedById { get; set; }
    public DateTime UploadedAt { get; set; }
    public int ItemCount { get; set; }
}

/// <summary>Cấu hình hệ thống dạng key-value (ngưỡng trùng, giờ cảnh báo sắp tới hạn…).</summary>
public class Setting
{
    [Key, MaxLength(100)] public string Key { get; set; } = "";
    [MaxLength(500)] public string Value { get; set; } = "";
}
