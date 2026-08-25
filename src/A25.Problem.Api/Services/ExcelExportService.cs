using ClosedXML.Excel;
using A25.Problem.Api.Domain;

namespace A25.Problem.Api.Services;

public record ExportFilters(int? BranchId, DateTime? From, DateTime? To);

/// <summary>Xuất báo cáo Excel (.xlsx) bằng ClosedXML — 4 loại báo cáo.</summary>
public class ExcelExportService
{
    private static readonly Dictionary<IncidentStatus, string> StatusVi = new()
    {
        [IncidentStatus.New] = "Mới",
        [IncidentStatus.Processing] = "Đang xử lý",
        [IncidentStatus.Resolved] = "Đã xử lý",
        [IncidentStatus.Closed] = "Đã đóng",
    };

    private readonly DeadlineService _deadline;

    public ExcelExportService(DeadlineService deadline) => _deadline = deadline;

    public async Task ExportAsync(Stream output, string type, List<Incident> incidents,
        List<Branch> branches, List<Category> categories, List<SeverityLevel> severities,
        List<DuplicateGroup> groups, ExportFilters filters)
    {
        using var wb = new XLWorkbook();

        var filtered = incidents.AsEnumerable();
        if (filters.BranchId is int b) filtered = filtered.Where(i => i.BranchId == b);
        if (filters.From is DateTime from) filtered = filtered.Where(i => i.ReportedAt >= from);
        if (filters.To is DateTime to) filtered = filtered.Where(i => i.ReportedAt <= to);
        var list = filtered.ToList();

        switch (type)
        {
            case "overdue":
                BuildIncidentSheet(wb.AddWorksheet("Sự cố quá hạn"),
                    list.Where(i => _deadline.Evaluate(i).State == DeadlineState.Overdue).ToList(),
                    "DANH SÁCH SỰ CỐ QUÁ HẠN", branches, categories, severities);
                break;
            case "duplicates":
                BuildDuplicateSheet(wb.AddWorksheet("Nhóm trùng lặp"), groups, incidents, branches);
                break;
            case "branch-summary":
                BuildBranchSummarySheet(wb.AddWorksheet("Tổng hợp chi nhánh"), list, branches);
                break;
            default:
                BuildIncidentSheet(wb.AddWorksheet("Danh sách sự cố"), list,
                    "DANH SÁCH SỰ CỐ GIAO BAN", branches, categories, severities);
                break;
        }

        await Task.Run(() => wb.SaveAs(output));
    }

    // ---------- sheets ----------
    private static void BuildIncidentSheet(IXLWorksheet ws, List<Incident> rows, string title,
        List<Branch> branches, List<Category> categories, List<SeverityLevel> severities)
    {
        var deadline = new DeadlineService();
        string BranchName(int id) => branches.FirstOrDefault(x => x.Id == id)?.Name ?? "";
        string CatName(int id) => categories.FirstOrDefault(x => x.Id == id)?.Name ?? "";
        string SevName(int id) => severities.FirstOrDefault(x => x.Id == id)?.Name ?? "";

        ws.Cell(1, 1).Value = $"{title} (xuất lúc {DateTime.Now:dd/MM/yyyy HH:mm})";
        ws.Range(1, 1, 1, 12).Merge();
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontColor = XLColor.FromHtml("#1F4E79");

        var headers = new[] { "Mã SC", "Chi nhánh", "Tiêu đề", "Nhóm", "Mức độ", "Thời điểm xảy ra",
            "Ghi nhận", "Hạn xử lý", "Trạng thái", "Đánh giá hạn", "Người phụ trách", "Ghi chú xử lý" };
        for (var c = 0; c < headers.Length; c++) ws.Cell(2, c + 1).Value = headers[c];
        StyleHeader(ws, 2, headers.Length);

        var r = 3;
        foreach (var i in rows)
        {
            var dl = deadline.Evaluate(i);
            ws.Cell(r, 1).Value = i.Code;
            ws.Cell(r, 2).Value = BranchName(i.BranchId);
            ws.Cell(r, 3).Value = i.Title;
            ws.Cell(r, 4).Value = CatName(i.CategoryId);
            ws.Cell(r, 5).Value = SevName(i.SeverityId);
            ws.Cell(r, 6).Value = Fmt(i.OccurredAt);
            ws.Cell(r, 7).Value = Fmt(i.ReportedAt);
            ws.Cell(r, 8).Value = Fmt(i.DeadlineAt);
            ws.Cell(r, 9).Value = StatusVi[i.Status];
            ws.Cell(r, 10).Value = dl.State switch
            {
                DeadlineState.Done => dl.Late ? "Xong (muộn)" : "Hoàn thành",
                DeadlineState.Overdue => "Quá hạn",
                DeadlineState.Soon => "Sắp tới hạn",
                _ => "Trong hạn",
            };
            ws.Cell(r, 11).Value = i.Assignee;
            ws.Cell(r, 12).Value = i.ResolutionNote;
            if (dl.State == DeadlineState.Overdue)
                ws.Cell(r, 10).Style.Font.FontColor = XLColor.FromHtml("#D64545");
            r++;
        }

        ws.Column(1).Width = 11; ws.Column(2).Width = 28; ws.Column(3).Width = 42;
        ws.Column(4).Width = 14; ws.Column(5).Width = 12; ws.Column(6).Width = 17;
        ws.Column(7).Width = 17; ws.Column(8).Width = 17; ws.Column(9).Width = 13;
        ws.Column(10).Width = 14; ws.Column(11).Width = 18; ws.Column(12).Width = 26;
        ws.SheetView.FreezeRows(2);
    }

    private static void BuildDuplicateSheet(IXLWorksheet ws, List<DuplicateGroup> groups,
        List<Incident> incidents, List<Branch> branches)
    {
        ws.Cell(1, 1).Value = $"BÁO CÁO NHÓM SỰ CỐ TRÙNG LẶP (xuất lúc {DateTime.Now:dd/MM/yyyy HH:mm})";
        ws.Range(1, 1, 1, 6).Merge();
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(1, 1).Style.Font.Bold = true;

        var headers = new[] { "Mã nhóm", "Sự cố gốc", "Sự cố nghi trùng", "Chi nhánh", "Điểm tương đồng", "Trạng thái nhóm" };
        for (var c = 0; c < headers.Length; c++) ws.Cell(2, c + 1).Value = headers[c];
        StyleHeader(ws, 2, headers.Length);

        var r = 3;
        foreach (var g in groups)
        {
            var master = incidents.FirstOrDefault(i => i.Id == g.MasterIncidentId);
            foreach (var m in incidents.Where(i => i.DuplicateGroupId == g.Id && i.Id != g.MasterIncidentId))
            {
                ws.Cell(r, 1).Value = g.Id;
                ws.Cell(r, 2).Value = master?.Code ?? "";
                ws.Cell(r, 3).Value = m.Code;
                ws.Cell(r, 4).Value = branches.FirstOrDefault(x => x.Id == m.BranchId)?.Name ?? "";
                ws.Cell(r, 5).Value = $"{g.Similarity * 100:0}%";
                ws.Cell(r, 6).Value = g.Status switch
                {
                    DuplicateGroupStatus.Confirmed => "Đã gộp",
                    DuplicateGroupStatus.Rejected => "Không trùng",
                    _ => "Chờ xác nhận",
                };
                r++;
            }
        }
        ws.Column(1).Width = 10; ws.Column(2).Width = 14; ws.Column(3).Width = 14;
        ws.Column(4).Width = 28; ws.Column(5).Width = 16; ws.Column(6).Width = 15;
        ws.SheetView.FreezeRows(2);
    }

    private void BuildBranchSummarySheet(IXLWorksheet ws, List<Incident> incidents, List<Branch> branches)
    {
        ws.Cell(1, 1).Value = "TỔNG HỢP SỰ CỐ THEO CHI NHÁNH";
        ws.Range(1, 1, 1, 9).Merge();
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(1, 1).Style.Font.Bold = true;

        var headers = new[] { "Mã CN", "Chi nhánh", "Khu vực", "Tổng sự cố", "Mới", "Đang xử lý", "Đã xử lý/đóng", "Quá hạn", "Sắp tới hạn" };
        for (var c = 0; c < headers.Length; c++) ws.Cell(2, c + 1).Value = headers[c];
        StyleHeader(ws, 2, headers.Length);

        var r = 3;
        foreach (var b in branches)
        {
            var list = incidents.Where(i => i.BranchId == b.Id).ToList();
            ws.Cell(r, 1).Value = b.Code;
            ws.Cell(r, 2).Value = b.Name;
            ws.Cell(r, 3).Value = b.Region;
            ws.Cell(r, 4).Value = list.Count;
            ws.Cell(r, 5).Value = list.Count(i => i.Status == IncidentStatus.New);
            ws.Cell(r, 6).Value = list.Count(i => i.Status == IncidentStatus.Processing);
            ws.Cell(r, 7).Value = list.Count(i => i.Status is IncidentStatus.Resolved or IncidentStatus.Closed);
            ws.Cell(r, 8).Value = list.Count(i => _deadline.Evaluate(i).State == DeadlineState.Overdue);
            ws.Cell(r, 9).Value = list.Count(i => _deadline.Evaluate(i).State == DeadlineState.Soon);
            r++;
        }
        ws.Column(1).Width = 9; ws.Column(2).Width = 30; ws.Column(3).Width = 16;
        ws.Column(4).Width = 11; ws.Column(5).Width = 8; ws.Column(6).Width = 13;
        ws.Column(7).Width = 15; ws.Column(8).Width = 10; ws.Column(9).Width = 13;
        ws.SheetView.FreezeRows(2);
    }

    // ---------- helpers ----------
    private static void StyleHeader(IXLWorksheet ws, int row, int colCount)
    {
        var range = ws.Range(row, 1, row, colCount);
        range.Style.Fill.BackgroundColor = XLColor.FromHtml("#1F4E79");
        range.Style.Font.FontColor = XLColor.White;
        range.Style.Font.Bold = true;
        range.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        range.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        range.Style.Alignment.WrapText = true;
        ws.Row(row).Height = 26;
    }

    private static string Fmt(DateTime dt) => dt.ToLocalTime().ToString("dd/MM/yyyy HH:mm");
}
