using A25.Problem.Api.Domain;

namespace A25.Problem.Api.Dtos;

// ---------- Auth ----------
public record LoginRequest(string Username, string Password);
public record LoginResponse(string Token, UserDto User);
public record UserDto(int Id, string Username, string FullName, string Role, int? BranchId);

// ---------- Danh mục ----------
public record BranchDto(int Id, string Code, string Name, string Region, bool IsActive);
public record CategoryDto(int Id, string Name);
public record SeverityDto(int Id, string Name, int SlaHours);

// ---------- Sự cố ----------
public record IncidentDto(
    int Id, string Code, int BranchId, string? BranchName,
    int CategoryId, string? CategoryName,
    int SeverityId, string? SeverityName,
    string Title, string Description,
    DateTime OccurredAt, DateTime ReportedAt, DateTime DeadlineAt,
    string Status, string Assignee, string ResolutionNote,
    string SourceType, string? SourceFileName,
    int? DuplicateGroupId,
    string DeadlineStatus, bool DeadlineLate, double HoursToDeadline);

public record PagedDto<T>(int Page, int PageSize, int Total, List<T> Items);

public record CreateIncidentRequest(
    int? BranchId, int CategoryId, int SeverityId,
    string Title, string Description, DateTime? OccurredAt);

public record UpdateIncidentRequest(
    string? Status, string? Assignee, string? ResolutionNote, int? SeverityId);

public record SimilarMatchDto(IncidentDto Incident, double Score);
public record CreateIncidentResultDto(IncidentDto Incident, List<SimilarMatchDto> SimilarIncidents, DuplicateGroupDto? DuplicateGroup);

// ---------- Trùng lặp ----------
public record DuplicateGroupDto(
    int Id, int MasterId, double Similarity, string Status, DateTime CreatedAt,
    List<IncidentDto> Members);
public record ConfirmDuplicateRequest(bool IsDuplicate);

// ---------- Upload Word ----------
public record UploadParsedItemDto(
    string Title, string Description, int CategoryId, int SeverityId,
    DateTime? OccurredAt, string? TimeCell);
public record UploadParseResultDto(
    string FileName, int BranchId, string? BranchName,
    string Mode, int ParagraphCount, int TableCount, List<UploadParsedItemDto> Items);
public record ConfirmUploadRequest(int BranchId, string FileName, List<UploadParsedItemDto> Items);
public record UploadDuplicateInfoDto(string IncidentCode, List<SimilarMatchDto> Matches);
public record ConfirmUploadResultDto(int CreatedCount, List<IncidentDto> Created, List<UploadDuplicateInfoDto> DuplicatesFound);

// ---------- Dashboard ----------
public record DashboardSummaryDto(
    int Total, int NewCount, int ProcessingCount, int ResolvedCount,
    int OverdueCount, int SoonCount, int PendingDuplicateGroups,
    List<CategoryCountDto> ByCategory,
    List<BranchCountDto> TopBranches,
    List<IncidentDto> Recent);
public record CategoryCountDto(string Name, int Count);
public record BranchCountDto(int BranchId, string BranchName, int Count, int Overdue);
