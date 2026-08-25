using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace A25.Problem.Api.Services;

public record WordParsedItem(
    string Title, string Description, int CategoryId, int SeverityId,
    DateTime? OccurredAt, string? TimeCell);

public record WordParseResult(string Mode, int ParagraphCount, int TableCount, List<WordParsedItem> Items);

/// <summary>
/// Đọc file .docx (không cần thư viện Office): giải nén zip + parse word/document.xml.
/// Hỗ trợ 2 dạng: bảng sự cố (có dòng tiêu đề) và đoạn văn tự do đánh số.
/// </summary>
public class WordDocxParserService
{
    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    public async Task<WordParseResult> ParseAsync(Stream docxStream, CancellationToken ct = default)
    {
        using var zip = new ZipArchive(docxStream, ZipArchiveMode.Read, leaveOpen: true);
        var entry = zip.GetEntry("word/document.xml")
            ?? throw new InvalidDataException("File không phải .docx hợp lệ (thiếu word/document.xml)");

        XDocument doc;
        await using (var s = entry.Open())
        {
            doc = await XDocument.LoadAsync(s, LoadOptions.None, ct);
        }
        var body = doc.Root?.Element(W + "body") ?? throw new InvalidDataException("document.xml không có body");

        var paragraphs = new List<string>();
        var tables = new List<List<List<string>>>();

        foreach (var el in body.Elements())
        {
            if (el.Name == W + "p")
            {
                var text = ParagraphText(el);
                if (!string.IsNullOrWhiteSpace(text)) paragraphs.Add(text);
            }
            else if (el.Name == W + "tbl")
            {
                tables.Add(ReadTable(el));
            }
        }

        var items = new List<WordParsedItem>();
        var mode = "paragraph";

        // --- Dạng 1: bảng có header chứa từ khóa sự cố ---
        foreach (var rows in tables)
        {
            if (rows.Count < 2) continue;
            var header = string.Join(" | ", rows[0]).ToLowerInvariant();
            if (!Regex.IsMatch(header, @"sự cố|nội dung|mô tả|tiêu đề")) continue;

            mode = "table";
            int ColOf(params string[] keys) =>
                rows[0].FindIndex(c => keys.Any(k => c.ToLowerInvariant().Contains(k)));

            var cTitle = ColOf("sự cố", "nội dung", "tiêu đề", "mô tả");
            var cTime = ColOf("thời gian", "giờ", "ngày");
            var cNote = ColOf("ghi chú", "xử lý", "tình trạng");

            for (var r = 1; r < rows.Count; r++)
            {
                var row = rows[r];
                var title = cTitle >= 0 && cTitle < row.Count ? row[cTitle].Trim() : "";
                var note = cNote >= 0 && cNote < row.Count ? row[cNote] : "";
                var timeCell = cTime >= 0 && cTime < row.Count ? row[cTime] : "";

                // cột đầu là STT → tiêu đề nằm ở cột kế
                if (Regex.IsMatch(title, @"^\d+$") && row.Count > 1)
                {
                    title = row[1].Trim();
                    note = row.Count > 2 ? row[2] : "";
                    timeCell = cTime > 1 && cTime < row.Count ? row[cTime] : timeCell;
                }
                if (string.IsNullOrWhiteSpace(title)) continue;
                items.Add(BuildItem(title, note, timeCell));
            }
        }

        // --- Dạng 2: đoạn văn tự do ---
        if (mode == "paragraph")
        {
            var numbered = new Regex(@"^\s*(\d{1,3})[.)]\s*(.+)$");
            foreach (var p in paragraphs)
            {
                if (Regex.IsMatch(p, @"giao ban|báo cáo|chi nhánh|cộng hòa|độc lập|kính gửi", RegexOptions.IgnoreCase) && p.Length < 80)
                    continue;
                var m = numbered.Match(p);
                var text = m.Success ? m.Groups[2].Value : p;
                if (text.Length < 10) continue;

                var sep = text.IndexOfAny(new[] { '-', '–', ':' });
                var title = sep > 0 ? text[..sep].Trim() : text;
                var desc = sep > 0 ? text[(sep + 1)..].Trim() : text;
                items.Add(BuildItem(title.Length > 160 ? title[..160] : title, desc, ""));
                if (items.Count >= 30) break;
            }
        }

        return new WordParseResult(mode, paragraphs.Count, tables.Count, items);
    }

    // ---------- helpers ----------
    private static string ParagraphText(XElement p)
    {
        var sb = new StringBuilder();
        foreach (var t in p.Descendants(W + "t")) sb.Append(t.Value);
        return sb.ToString().Trim();
    }

    private static List<List<string>> ReadTable(XElement tbl)
    {
        var rows = new List<List<string>>();
        foreach (var tr in tbl.Elements(W + "tr"))
        {
            var cells = new List<string>();
            foreach (var tc in tr.Elements(W + "tc"))
            {
                var sb = new StringBuilder();
                foreach (var p in tc.Descendants(W + "p"))
                {
                    if (sb.Length > 0) sb.Append(' ');
                    sb.Append(ParagraphText(p));
                }
                cells.Add(sb.ToString().Trim());
            }
            rows.Add(cells);
        }
        return rows;
    }

    private static WordParsedItem BuildItem(string title, string description, string timeCell)
    {
        var full = $"{title} {description}";
        return new WordParsedItem(
            Title: title.Length > 200 ? title[..200] : title,
            Description: (description ?? "").Length > 1000 ? description[..1000] : description ?? "",
            CategoryId: GuessCategory(full),
            SeverityId: GuessSeverity(full),
            OccurredAt: TryParseDateLoose(timeCell),
            TimeCell: string.IsNullOrWhiteSpace(timeCell) ? null : timeCell);
    }

    private static readonly (int Id, string[] Keys)[] CategoryHints =
    {
        (1, new[] { "điện", "aptomat", "chập điện", "mất điện", "bóng đèn", "ổ cắm" }),
        (2, new[] { "nước", "rò", "ống", "vòi", "bơm", "thấm", "máy nước nóng" }),
        (3, new[] { "mạng", "wifi", "internet", "it", "máy tính", "modem", "truyền hình" }),
        (4, new[] { "điều hòa", "tivi", "tủ lạnh", "khóa", "thang máy", "nội thất", "giường" }),
        (5, new[] { "cháy", "khói", "pccc", "thoát hiểm", "an ninh", "camera" }),
        (6, new[] { "thái độ", "phục vụ", "phản ánh", "góp ý", "nhân viên" }),
    };

    private static int GuessCategory(string text)
    {
        var t = text.ToLowerInvariant();
        foreach (var (id, keys) in CategoryHints)
            if (keys.Any(t.Contains)) return id;
        return 7;
    }

    private static int GuessSeverity(string text)
    {
        var t = text.ToLowerInvariant();
        if (Regex.IsMatch(t, @"khẩn cấp|cháy|chập điện|nguy hiểm|ngay lập tức")) return 1;
        if (Regex.IsMatch(t, @"không hoạt động|mất|không mát|không lạnh|rò rỉ|kêu")) return 2;
        if (Regex.IsMatch(t, @"chập chờn|yếu|kẹt|nhấp nháy")) return 3;
        return 4;
    }

    private static DateTime? TryParseDateLoose(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return null;
        var m = Regex.Match(s, @"(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})");
        if (!m.Success) return null;
        var year = m.Groups[3].Value.Length == 2 ? 2000 + int.Parse(m.Groups[3].Value) : int.Parse(m.Groups[3].Value);
        try
        {
            return new DateTime(year, int.Parse(m.Groups[2].Value), int.Parse(m.Groups[1].Value), 8, 0, 0, DateTimeKind.Utc);
        }
        catch { return null; }
    }
}
