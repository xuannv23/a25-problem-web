using System.Text;
using System.Text.RegularExpressions;

namespace A25.Problem.Api.Services;

/// <summary>
/// Công cụ xử lý văn bản tiếng Việt + tính điểm tương đồng.
/// Dùng cho nhận diện sự cố trùng lặp (kết hợp TF-IDF cosine và bigram Dice).
/// </summary>
public static class TextSimilarityEngine
{
    private static readonly HashSet<string> Stopwords = new(StringComparer.Ordinal)
    {
        "và", "của", "là", "có", "không", "được", "bị", "đã", "đang", "cho", "với", "này", "kia",
        "một", "các", "những", "trong", "ngoài", "trên", "dưới", "tại", "ở", "từ", "đến", "khi",
        "rất", "quá", "nên", "nhưng", "thì", "ra", "vào", "lên", "xuống", "phòng", "tầng",
    };

    /// <summary>Chuẩn hóa: lowercase, bỏ số, bỏ ký tự đặc biệt, gom khoảng trắng.</summary>
    public static string Normalize(string? s)
    {
        if (string.IsNullOrWhiteSpace(s)) return "";
        s = s.ToLowerInvariant();
        s = Regex.Replace(s, "[0-9]+", " ");
        // giữ chữ cái (kể cả Unicode), số và khoảng trắng
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s)
        {
            if (char.IsLetter(ch) || char.IsWhiteSpace(ch)) sb.Append(ch);
            else sb.Append(' ');
        }
        return Regex.Replace(sb.ToString(), @"\s+", " ").Trim();
    }

    public static List<string> Tokenize(string? s)
    {
        var tokens = new List<string>();
        foreach (var w in Normalize(s).Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            if (w.Length > 1 && !Stopwords.Contains(w)) tokens.Add(w);
        }
        return tokens;
    }

    public static HashSet<string> CharBigrams(string? s)
    {
        var t = Normalize(s).Replace(" ", "");
        var set = new HashSet<string>();
        for (var i = 0; i + 1 < t.Length; i++) set.Add(t.Substring(i, 2));
        return set;
    }

    public static double Dice(HashSet<string> a, HashSet<string> b)
    {
        if (a.Count == 0 || b.Count == 0) return 0;
        var inter = 0;
        foreach (var x in a) if (b.Contains(x)) inter++;
        return 2.0 * inter / (a.Count + b.Count);
    }

    /// <summary>Vector TF-IDF chuẩn hóa L2 (idf truyền vào từ ngoài).</summary>
    public static Dictionary<string, double> TfIdfVector(string text, IReadOnlyDictionary<string, double> idf)
    {
        var vec = new Dictionary<string, double>();
        foreach (var t in Tokenize(text))
        {
            if (!idf.TryGetValue(t, out var w)) continue;
            vec[t] = vec.GetValueOrDefault(t) + w;
        }
        var norm = Math.Sqrt(vec.Values.Sum(v => v * v));
        if (norm > 0)
        {
            foreach (var k in vec.Keys.ToList()) vec[k] /= norm;
        }
        return vec;
    }

    public static double Cosine(Dictionary<string, double> a, Dictionary<string, double> b)
    {
        double dot = 0;
        foreach (var (k, v) in a)
            if (b.TryGetValue(k, out var v2)) dot += v * v2;
        return dot;
    }

    /// <summary>
    /// Điểm tương đồng tổng hợp 0..1:
    /// 0.65 * cosine(TF-IDF) + 0.35 * Dice(bigram ký tự).
    /// </summary>
    public static double Similarity(string textA, string textB, IReadOnlyDictionary<string, double> idf)
    {
        var cos = Cosine(TfIdfVector(textA, idf), TfIdfVector(textB, idf));
        var dice = Dice(CharBigrams(textA), CharBigrams(textB));
        return Math.Min(1.0, 0.65 * cos + 0.35 * dice);
    }

    /// <summary>Tính IDF từ tập văn bản (mỗi sự cố là 1 văn bản).</summary>
    public static Dictionary<string, double> BuildIdf(IEnumerable<string> documents)
    {
        var df = new Dictionary<string, int>();
        var n = 0;
        foreach (var doc in documents)
        {
            n++;
            foreach (var t in Tokenize(doc).Distinct())
                df[t] = df.GetValueOrDefault(t) + 1;
        }
        n = Math.Max(1, n);
        return df.ToDictionary(kv => kv.Key, kv => Math.Log((n + 1.0) / (kv.Value + 1)) + 1);
    }
}
