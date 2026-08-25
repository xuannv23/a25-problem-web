using A25.Problem.Api.Domain;

namespace A25.Problem.Api.Services;

public record DeadlineInfo(DeadlineState State, bool Late, double HoursLeft);

/// <summary>Tính trạng thái hạn xử lý (SLA) của sự cố.</summary>
public class DeadlineService
{
    /// <summary>Số giờ còn lại được coi là "sắp tới hạn" (cấu hình được).</summary>
    public int SoonThresholdHours { get; set; } = 24;

    public DeadlineInfo Evaluate(Incident incident, DateTime? at = null)
    {
        var now = at ?? DateTime.UtcNow;
        var isClosed = incident.Status is IncidentStatus.Resolved or IncidentStatus.Closed;

        if (isClosed)
        {
            var late = incident.ResolvedAt.HasValue
                ? incident.ResolvedAt.Value > incident.DeadlineAt
                : now > incident.DeadlineAt;
            return new DeadlineInfo(DeadlineState.Done, late, 0);
        }

        var hoursLeft = (incident.DeadlineAt - now).TotalHours;
        if (hoursLeft < 0) return new DeadlineInfo(DeadlineState.Overdue, true, hoursLeft);
        if (hoursLeft <= SoonThresholdHours) return new DeadlineInfo(DeadlineState.Soon, false, hoursLeft);
        return new DeadlineInfo(DeadlineState.Ok, false, hoursLeft);
    }
}
