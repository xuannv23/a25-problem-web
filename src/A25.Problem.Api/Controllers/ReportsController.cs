using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using A25.Problem.Api.Data;
using A25.Problem.Api.Services;

namespace A25.Problem.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/reports")]
public class ReportsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ExcelExportService _export;

    public ReportsController(AppDbContext db, ExcelExportService export)
    {
        _db = db;
        _export = export;
    }

    /// <summary>Xuất báo cáo Excel: type = all | overdue | duplicates | branch-summary.</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export(
        [FromQuery] string type = "all",
        [FromQuery] int? branchId = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null)
    {
        var incidents = await _db.Incidents
            .Include(i => i.Branch).Include(i => i.Category).Include(i => i.Severity)
            .OrderByDescending(i => i.ReportedAt)
            .ToListAsync();

        var groups = await _db.DuplicateGroups.ToListAsync();
        var branches = await _db.Branches.OrderBy(b => b.Id).ToListAsync();
        var categories = await _db.Categories.OrderBy(c => c.Id).ToListAsync();
        var severities = await _db.Severities.OrderBy(s => s.Id).ToListAsync();

        var ms = new MemoryStream();
        await _export.ExportAsync(ms, type, incidents, branches, categories, severities, groups,
            new ExportFilters(branchId, from, to));
        ms.Position = 0;

        var names = new Dictionary<string, string>
        {
            ["all"] = "danh-sach-su-co",
            ["overdue"] = "su-co-qua-han",
            ["duplicates"] = "nhom-trung-lap",
            ["branch-summary"] = "tong-hop-chi-nhanh",
        };
        var name = names.GetValueOrDefault(type, "bao-cao");
        return File(ms,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"a25-{name}-{DateTime.Now:yyyy-MM-dd}.xlsx");
    }
}
