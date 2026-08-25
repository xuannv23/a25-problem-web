using A25.Problem.Api.Domain;
using A25.Problem.Api.Dtos;

namespace A25.Problem.Api.Services;

/// <summary>Chuyển entity → DTO (kèm tính trạng thái hạn xử lý).</summary>
public static class DtoMapper
{
    public static string StatusName(IncidentStatus s) => s switch
    {
        IncidentStatus.New => "new",
        IncidentStatus.Processing => "processing",
        IncidentStatus.Resolved => "resolved",
        IncidentStatus.Closed => "closed",
        _ => "new",
    };

    public static string DeadlineName(DeadlineState s) => s switch
    {
        DeadlineState.Ok => "ok",
        DeadlineState.Soon => "soon",
        DeadlineState.Overdue => "overdue",
        DeadlineState.Done => "done",
        _ => "ok",
    };

    public static IncidentDto ToDto(Incident i, DeadlineService deadline)
    {
        var dl = deadline.Evaluate(i);
        return new IncidentDto(
            i.Id, i.Code, i.BranchId, i.Branch?.Name,
            i.CategoryId, i.Category?.Name,
            i.SeverityId, i.Severity?.Name,
            i.Title, i.Description,
            i.OccurredAt, i.ReportedAt, i.DeadlineAt,
            StatusName(i.Status), i.Assignee, i.ResolutionNote,
            i.SourceType == IncidentSource.WordUpload ? "word" : "form",
            i.SourceFileName, i.DuplicateGroupId,
            DeadlineName(dl.State), dl.Late, Math.Round(dl.HoursLeft, 1));
    }
}
