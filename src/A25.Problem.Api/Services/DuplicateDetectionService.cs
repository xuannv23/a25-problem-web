using A25.Problem.Api.Domain;

namespace A25.Problem.Api.Services;

public record DuplicateMatch(Incident Incident, double Score);

public class DuplicateDetectionOptions
{
    /// <summary>Ngưỡng điểm tương đồng để nghi ngờ trùng (0..1).</summary>
    public double Threshold { get; set; } = 0.52;
    /// <summary>Cửa sổ thời gian xem xét trùng (ngày).</summary>
    public int TimeWindowDays { get; set; } = 30;
}

/// <summary>
/// Nhận diện sự cố trùng lặp 2 tầng:
/// (1) Rule-based lọc ứng viên: cùng chi nhánh HOẶC cùng nhóm + cửa sổ thời gian.
/// (2) Chấm điểm ngữ nghĩa: TF-IDF cosine + bigram Dice (hoặc embedding ngoài).
/// </summary>
public class DuplicateDetectionService
{
    private readonly DuplicateDetectionOptions _opts;
    public DuplicateDetectionService(DuplicateDetectionOptions opts) => _opts = opts;

    /// <summary>Tìm sự cố nghi ngờ trùng với sự cố mới (chưa lưu vào DB).</summary>
    public List<DuplicateMatch> FindDuplicates(Incident candidate, IEnumerable<Incident> all)
    {
        var corpus = all.ToList();
        var idf = TextSimilarityEngine.BuildIdf(
            corpus.Select(i => $"{i.Title} {i.Description}")
                  .Append($"{candidate.Title} {candidate.Description}"));

        var candidateText = $"{candidate.Title} {candidate.Description}";
        var matches = new List<DuplicateMatch>();

        foreach (var it in corpus)
        {
            if (it.Id == candidate.Id) continue;
            if (it.Status is IncidentStatus.Resolved or IncidentStatus.Closed) continue; // chỉ so với sự cố đang mở
            if (Math.Abs((it.ReportedAt - candidate.ReportedAt).TotalDays) > _opts.TimeWindowDays) continue;
            if (it.BranchId != candidate.BranchId && it.CategoryId != candidate.CategoryId) continue;

            var score = TextSimilarityEngine.Similarity(candidateText, $"{it.Title} {it.Description}", idf);
            if (score >= _opts.Threshold) matches.Add(new DuplicateMatch(it, score));
        }

        return matches.OrderByDescending(m => m.Score).ToList();
    }
}
