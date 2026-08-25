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
[Route("api/uploads")]
public class UploadsController : ControllerBase
{
    private const long MaxFileSize = 10 * 1024 * 1024; // 10MB

    private readonly AppDbContext _db;
    private readonly DeadlineService _deadline;
    private readonly DuplicateDetectionService _duplicates;
    private readonly WordDocxParserService _parser;

    public UploadsController(AppDbContext db, DeadlineService deadline,
        DuplicateDetectionService duplicates, WordDocxParserService parser)
    {
        _db = db;
        _deadline = deadline;
        _duplicates = duplicates;
        _parser = parser;
    }

    private int UserId => int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "0");
    private string Role => User.FindFirstValue(ClaimTypes.Role) ?? "";
    private int? ClaimBranchId => int.TryParse(User.FindFirstValue("branchId"), out var b) && b > 0 ? b : null;

    /// <summary>Upload file Word (.docx) → AI/parser trích xuất danh sách sự cố dự kiến (chưa lưu).</summary>
    [HttpPost("word-parse")]
    [RequestSizeLimit(MaxFileSize)]
    public async Task<ActionResult<UploadParseResultDto>> WordParse(IFormFile? file, [FromForm] int branchId = 0)
    {
        if (file is null || file.Length == 0) return BadRequest(new { error = "Chưa chọn file" });
        if (!file.FileName.EndsWith(".docx", StringComparison.OrdinalIgnoreCase))
            return BadRequest(new { error = "Chỉ hỗ trợ file .docx (bản xem trước)" });

        branchId = branchId > 0 ? branchId : (ClaimBranchId ?? 1);
        var branch = await _db.Branches.FindAsync(branchId);

        try
        {
            await using var stream = file.OpenReadStream();
            var result = await _parser.ParseAsync(stream);
            return Ok(new UploadParseResultDto(
                file.FileName, branchId, branch?.Name, result.Mode,
                result.ParagraphCount, result.TableCount,
                result.Items.Select(it => new UploadParsedItemDto(
                    it.Title, it.Description, it.CategoryId, it.SeverityId, it.OccurredAt, it.TimeCell)).ToList()));
        }
        catch (Exception ex)
        {
            return BadRequest(new { error = $"Không đọc được file: {ex.Message}" });
        }
    }

    /// <summary>Xác nhận các sự cố đã trích xuất → tạo hàng loạt, kèm kiểm tra trùng lặp.</summary>
    [HttpPost("confirm")]
    public async Task<ActionResult<ConfirmUploadResultDto>> Confirm([FromBody] ConfirmUploadRequest req)
    {
        if (req.Items.Count == 0) return BadRequest(new { error = "Không có sự cố nào được chọn" });

        var branchId = Role == "Branch" && ClaimBranchId is int cb ? cb : (req.BranchId > 0 ? req.BranchId : 1);
        var now = DateTime.UtcNow;
        var created = new List<Incident>();
        var dupMatches = new List<(Incident Incident, List<DuplicateMatch> Matches)>();
        var dupInfos = new List<UploadDuplicateInfoDto>();
        var corpus = await _db.Incidents
            .Include(i => i.Branch).Include(i => i.Category).Include(i => i.Severity)
            .ToListAsync();

        foreach (var item in req.Items.Take(50))
        {
            if (string.IsNullOrWhiteSpace(item.Title)) continue;
            var severity = await _db.Severities.FindAsync(item.SeverityId) ?? await _db.Severities.FirstAsync();

            var incident = new Incident
            {
                BranchId = branchId,
                CategoryId = item.CategoryId,
                SeverityId = severity.Id,
                Title = item.Title.Trim(),
                Description = item.Description?.Trim() ?? "",
                OccurredAt = item.OccurredAt ?? now.AddHours(-1),
                ReportedAt = now,
                DeadlineAt = now.AddHours(severity.SlaHours),
                SourceType = IncidentSource.WordUpload,
                SourceFileName = req.FileName,
                CreatedById = UserId,
                CreatedAt = now,
            };

            var matches = _duplicates.FindDuplicates(incident, corpus);
            if (matches.Count > 0)
            {
                dupMatches.Add((incident, matches));
                var master = matches[0].Incident;
                var group = master.DuplicateGroupId is int gid
                    ? await _db.DuplicateGroups.FirstOrDefaultAsync(g => g.Id == gid && g.Status == DuplicateGroupStatus.Pending)
                    : null;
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

            corpus.Add(incident);
            _db.Incidents.Add(incident);
            created.Add(incident);
        }

        _db.UploadLogs.Add(new UploadLog
        {
            FileName = req.FileName ?? "",
            BranchId = branchId,
            UploadedById = UserId,
            UploadedAt = now,
            ItemCount = created.Count,
        });

        await _db.SaveChangesAsync();
        foreach (var i in created) i.Code = $"SC-{i.Id:00000}";
        await _db.SaveChangesAsync();

        // mã sự cố chỉ có sau khi lưu → dựng thông tin trùng lặp ở đây
        foreach (var (incident, matches) in dupMatches)
        {
            dupInfos.Add(new UploadDuplicateInfoDto(
                incident.Code,
                matches.Take(3).Select(m => new SimilarMatchDto(
                    DtoMapper.ToDto(m.Incident, _deadline), Math.Round(m.Score, 2))).ToList()));
        }

        return StatusCode(201, new ConfirmUploadResultDto(
            created.Count,
            created.Select(i => DtoMapper.ToDto(i, _deadline)).ToList(),
            dupInfos));
    }
}
