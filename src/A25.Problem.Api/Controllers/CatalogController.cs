using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using A25.Problem.Api.Data;
using A25.Problem.Api.Dtos;

namespace A25.Problem.Api.Controllers;

[ApiController]
[Route("api")]
public class CatalogController : ControllerBase
{
    private readonly AppDbContext _db;
    public CatalogController(AppDbContext db) => _db = db;

    [AllowAnonymous]
    [HttpGet("branches")]
    public async Task<ActionResult<List<BranchDto>>> Branches() =>
        Ok(await _db.Branches.Where(b => b.IsActive).OrderBy(b => b.Id)
            .Select(b => new BranchDto(b.Id, b.Code, b.Name, b.Region, b.IsActive)).ToListAsync());

    [AllowAnonymous]
    [HttpGet("categories")]
    public async Task<ActionResult<List<CategoryDto>>> Categories() =>
        Ok(await _db.Categories.OrderBy(c => c.Id)
            .Select(c => new CategoryDto(c.Id, c.Name)).ToListAsync());

    [AllowAnonymous]
    [HttpGet("severities")]
    public async Task<ActionResult<List<SeverityDto>>> Severities() =>
        Ok(await _db.Severities.OrderBy(s => s.Id)
            .Select(s => new SeverityDto(s.Id, s.Name, s.SlaHours)).ToListAsync());
}
