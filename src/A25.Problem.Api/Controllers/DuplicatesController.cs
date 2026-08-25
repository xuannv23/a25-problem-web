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
[Route("api/duplicates")]
public class DuplicatesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly DeadlineService _deadline;

    public DuplicatesController(AppDbContext db, DeadlineService deadline)
    {
        _db = db;
        _deadline = deadline;
    }

    [HttpGet]
    public async Task<ActionResult<List<DuplicateGroupDto>>> List([FromQuery] string status = "pending")
    {
        if (!Enum.TryParse<DuplicateGroupStatus>(status, true, out var st)) st = DuplicateGroupStatus.Pending;

        var groups = await _db.DuplicateGroups.Where(g => g.Status == st)
            .OrderByDescending(g => g.CreatedAt).ToListAsync();

        var result = new List<DuplicateGroupDto>();
        foreach (var g in groups)
        {
            var members = await _db.Incidents
                .Include(i => i.Branch).Include(i => i.Category).Include(i => i.Severity)
                .Where(i => i.DuplicateGroupId == g.Id)
                .OrderBy(i => i.Id)
                .ToListAsync();
            if (members.Count < 2) continue;
            result.Add(new DuplicateGroupDto(
                g.Id, g.MasterIncidentId, g.Similarity, g.Status.ToString().ToLower(), g.CreatedAt,
                members.Select(m => DtoMapper.ToDto(m, _deadline)).ToList()));
        }
        return Ok(result);
    }

    /// <summary>Xác nhận nhóm trùng: gộp về sự cố gốc hoặc loại trừ.</summary>
    [HttpPost("{id:int}/confirm")]
    public async Task<ActionResult> Confirm(int id, [FromBody] ConfirmDuplicateRequest req)
    {
        var g = await _db.DuplicateGroups.FindAsync(id);
        if (g is null) return NotFound(new { error = "Không tìm thấy nhóm trùng lặp" });

        var userId = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "0");
        g.Status = req.IsDuplicate ? DuplicateGroupStatus.Confirmed : DuplicateGroupStatus.Rejected;
        g.ConfirmedById = userId;
        g.ConfirmedAt = DateTime.UtcNow;

        var members = await _db.Incidents.Where(i => i.DuplicateGroupId == id).ToListAsync();
        if (!req.IsDuplicate)
        {
            foreach (var m in members.Where(m => m.Id != g.MasterIncidentId)) m.DuplicateGroupId = null;
        }
        else
        {
            foreach (var m in members.Where(m => m.Id != g.MasterIncidentId && m.Status is IncidentStatus.New or IncidentStatus.Processing))
            {
                m.Status = IncidentStatus.Closed;
                m.ResolvedAt = DateTime.UtcNow;
                m.ResolutionNote = $"Gộp với sự cố gốc SC-{g.MasterIncidentId:00000} (trùng lặp).";
            }
        }

        await _db.SaveChangesAsync();
        return Ok(new { ok = true });
    }
}
