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
[Route("api/dashboard")]
public class DashboardController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly DeadlineService _deadline;

    public DashboardController(AppDbContext db, DeadlineService deadline)
    {
        _db = db;
        _deadline = deadline;
    }

    [HttpGet("summary")]
    public async Task<ActionResult<DashboardSummaryDto>> Summary()
    {
        var list = await _db.Incidents
            .Include(i => i.Branch).Include(i => i.Category).Include(i => i.Severity)
            .ToListAsync();
        var categories = await _db.Categories.OrderBy(c => c.Id).ToListAsync();
        var branches = await _db.Branches.ToListAsync();
        var pendingGroups = await _db.DuplicateGroups.CountAsync(g => g.Status == DuplicateGroupStatus.Pending);

        var byCategory = categories
            .Select(c => new CategoryCountDto(c.Name, list.Count(i => i.CategoryId == c.Id)))
            .ToList();

        var topBranches = list.GroupBy(i => i.BranchId)
            .Select(g => new BranchCountDto(
                g.Key,
                branches.FirstOrDefault(b => b.Id == g.Key)?.Name ?? "",
                g.Count(),
                g.Count(i => _deadline.Evaluate(i).State == DeadlineState.Overdue)))
            .OrderByDescending(x => x.Count)
            .Take(10)
            .ToList();

        var recent = list.OrderByDescending(i => i.ReportedAt).Take(8)
            .Select(i => DtoMapper.ToDto(i, _deadline)).ToList();

        return Ok(new DashboardSummaryDto(
            list.Count,
            list.Count(i => i.Status == IncidentStatus.New),
            list.Count(i => i.Status == IncidentStatus.Processing),
            list.Count(i => i.Status is IncidentStatus.Resolved or IncidentStatus.Closed),
            list.Count(i => _deadline.Evaluate(i).State == DeadlineState.Overdue),
            list.Count(i => _deadline.Evaluate(i).State == DeadlineState.Soon),
            pendingGroups,
            byCategory, topBranches, recent));
    }
}
