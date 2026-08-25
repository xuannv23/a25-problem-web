using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using A25.Problem.Api.Data;
using A25.Problem.Api.Domain;
using A25.Problem.Api.Dtos;
using A25.Problem.Api.Services;

namespace A25.Problem.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/incidents")]
public class IncidentsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly DeadlineService _deadline;
    private readonly DuplicateDetectionService _duplicates;

    public IncidentsController(AppDbContext db, DeadlineService deadline, DuplicateDetectionService duplicates)
    {
        _db = db;
        _deadline = deadline;
        _duplicates = duplicates;
    }

    private int UserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "0");
    private string Role => User.FindFirstValue(ClaimTypes.Role) ?? "";
    private int? ClaimBranchId => int.TryParse(User.FindFirstValue("branchId"), out var b) && b > 0 ? b : null;

    private IQueryable<Incident> IncludeAll() => _db.Incidents
        .Include(i => i.Branch)
        .Include(i => i.Category)
        .Include(i => i.Severity);

    [HttpGet]
    public async Task<ActionResult<PagedDto<IncidentDto>>> List(
        [FromQuery] int? branchId, [FromQuery] int? categoryId, [FromQuery] int? severityId,
        [FromQuery] string? status, [FromQuery] string? deadline, [FromQuery] string? q,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20)
    {
        var query = IncludeAll().AsQueryable();

        if (branchId is int b) query = query.Where(i => i.BranchId == b);
        if (categoryId is int c) query = query.Where(i => i.CategoryId == c);
        if (severityId is int s) query = query.Where(i => i.SeverityId == s);
        if (!string.IsNullOrEmpty(status) && Enum.TryParse<IncidentStatus>(status, true, out var st))
            query = query.Where(i => i.Status == st);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var kw = q.Trim().ToLower();
            query = query.Where(i => i.Code.ToLower().Contains(kw)
                || i.Title.ToLower().Contains(kw)
                || i.Description.ToLower().Contains(kw));
        }

        var total = await query.CountAsync();
        var items = await query.OrderByDescending(i => i.ReportedAt)
            .Skip((Math.Max(1, page) - 1) * pageSize).Take(Math.Clamp(pageSize, 1, 100))
            .ToListAsync();

        // lọc trạng thái hạn xử lý ở tầng bộ nhớ (deadline tính theo thời điểm hiện tại)
        var dtos = items.Select(i => DtoMapper.ToDto(i, _deadline)).ToList();
        if (!string.IsNullOrEmpty(deadline)) dtos = dtos.Where(d => d.DeadlineStatus == deadline).ToList();

        return Ok(new PagedDto<IncidentDto>(page, pageSize, total, dtos));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<IncidentDto>> Detail(int id)
    {
        var i = await IncludeAll().FirstOrDefaultAsync(x => x.Id == id);
        if (i is null) return NotFound(new { error = "Không tìm thấy sự cố" });
        return Ok(DtoMapper.ToDto(i, _deadline));
    }

    /// <summary>Tạo sự cố — tự động kiểm tra trùng lặp và tạo nhóm nếu có nghi ngờ.</summary>
    [HttpPost]
    public async Task<ActionResult<CreateIncidentResultDto>> Create([FromBody] CreateIncidentRequest req)
    {
        if (string.IsNullOrWhiteSpace(req.Title))
            return BadRequest(new { error = "Thiếu tiêu đề sự cố" });

        var branchId = Role == "Branch" && ClaimBranchId is int cb ? cb : (req.BranchId ?? 1);
        var severity = await _db.Severities.FindAsync(req.SeverityId) ?? await _db.Severities.FirstAsync();
        var now = DateTime.UtcNow;
        var reportedAt = DateTime.UtcNow;

        var incident = new Incident
        {
            BranchId = branchId,
            CategoryId = req.CategoryId,
            SeverityId = severity.Id,
            Title = req.Title.Trim(),
            Description = req.Description?.Trim() ?? "",
            OccurredAt = req.OccurredAt ?? reportedAt.AddHours(-1),
            ReportedAt = reportedAt,
            DeadlineAt = reportedAt.AddHours(severity.SlaHours),
            SourceType = IncidentSource.Form,
            CreatedById = UserId,
            CreatedAt = now,
        };

        // Kiểm tra trùng lặp với dữ liệu hiện có
        var corpus = await IncludeAll().ToListAsync();
        var matches = _duplicates.FindDuplicates(incident, corpus);
        DuplicateGroup? group = null;

        if (matches.Count > 0)
        {
            var master = matches[0].Incident;
            if (master.DuplicateGroupId is int gid)
            {
                group = await _db.DuplicateGroups.FirstOrDefaultAsync(g => g.Id == gid && g.Status == DuplicateGroupStatus.Pending);
                if (group is not null) group.Similarity = Math.Max(group.Similarity, matches[0].Score);
            }
            if (group is null)
            {
                group = new DuplicateGroup
                {
                    MasterIncidentId = master.Id,
                    Similarity = matches[0].Score,
                    Status = DuplicateGroupStatus.Pending,
                    CreatedAt = now,
                };
                _db.DuplicateGroups.Add(group);
                await _db.SaveChangesAsync();
                master.DuplicateGroupId = group.Id;
            }
            incident.DuplicateGroupId = group.Id;
        }

        _db.Incidents.Add(incident);
        await _db.SaveChangesAsync();
        incident.Code = $"SC-{incident.Id:00000}";
        await _db.SaveChangesAsync();

        var dto = DtoMapper.ToDto(await IncludeAll().FirstAsync(i => i.Id == incident.Id), _deadline);
        return StatusCode(201, new CreateIncidentResultDto(
            dto,
            matches.Take(5).Select(m => new SimilarMatchDto(
                DtoMapper.ToDto(m.Incident, _deadline), Math.Round(m.Score, 2))).ToList(),
            group is null ? null : new DuplicateGroupDto(group.Id, group.MasterIncidentId, group.Similarity, "pending", group.CreatedAt, new List<IncidentDto>())));
    }

    /// <summary>Cập nhật trạng thái xử lý / người phụ trách / ghi chú / mức nghiêm trọng.</summary>
    [HttpPut("{id:int}")]
    public async Task<ActionResult<IncidentDto>> Update(int id, [FromBody] UpdateIncidentRequest req)
    {
        var i = await IncludeAll().FirstOrDefaultAsync(x => x.Id == id);
        if (i is null) return NotFound(new { error = "Không tìm thấy sự cố" });

        if (!string.IsNullOrEmpty(req.Status) && Enum.TryParse<IncidentStatus>(req.Status, true, out var st))
        {
            var closable = st is IncidentStatus.Resolved or IncidentStatus.Closed;
            var wasOpen = i.Status is IncidentStatus.New or IncidentStatus.Processing;
            if (closable && wasOpen) i.ResolvedAt = DateTime.UtcNow;
            i.Status = st;
        }
        if (req.Assignee is not null) i.Assignee = req.Assignee;
        if (req.ResolutionNote is not null) i.ResolutionNote = req.ResolutionNote;
        if (req.SeverityId is int sevId)
        {
            var sev = await _db.Severities.FindAsync(sevId);
            if (sev is not null)
            {
                i.SeverityId = sev.Id;
                i.Severity = sev;
                i.DeadlineAt = i.ReportedAt.AddHours(sev.SlaHours);
            }
        }

        await _db.SaveChangesAsync();
        return Ok(DtoMapper.ToDto(i, _deadline));
    }
}
