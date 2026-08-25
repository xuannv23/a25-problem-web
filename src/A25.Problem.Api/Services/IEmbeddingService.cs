using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace A25.Problem.Api.Services;

/// <summary>
/// Trừu tượng hóa dịch vụ embedding phục vụ nhận diện trùng lặp.
/// Mặc định dùng engine local (hashing trick). Có thể thay bằng Azure OpenAI
/// embedding (AzureOpenAiEmbeddingService) bằng cách đổi đăng ký DI trong Program.cs.
/// </summary>
public interface IEmbeddingService
{
    Task<float[]> EmbedAsync(string text, CancellationToken ct = default);
    int Dimensions { get; }
}

/// <summary>
/// Embedding nội bộ: hashing trick 256 chiều + trọng số IDF rút gọn, chuẩn hóa L2.
/// Không cần gọi mạng — phù hợp demo/on-premise; chất lượng đủ để bắt trùng gần.
/// </summary>
public class LocalHashEmbeddingService : IEmbeddingService
{
    public int Dimensions => 256;

    public Task<float[]> EmbedAsync(string text, CancellationToken ct = default)
    {
        var vec = new float[Dimensions];
        foreach (var token in TextSimilarityEngine.Tokenize(text))
        {
            var h = StableHash(token);
            var idx = (int)(h % Dimensions);
            var sign = ((h >> 31) & 1) == 0 ? 1f : -1f;
            vec[idx] += sign;
        }
        var norm = MathF.Sqrt(vec.Sum(v => v * v));
        if (norm > 0)
            for (var i = 0; i < vec.Length; i++) vec[i] /= norm;
        return Task.FromResult(vec);
    }

    private static uint StableHash(string s)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(s));
        return BitConverter.ToUInt32(bytes, 0);
    }
}

/// <summary>
/// Adapter Azure OpenAI embeddings (text-embedding-3-small/large).
/// Cấu hình trong appsettings: "AzureOpenAi": { "Endpoint", "ApiKey", "Deployment" }.
/// </summary>
public class AzureOpenAiEmbeddingService : IEmbeddingService
{
    private readonly HttpClient _http;
    private readonly AzureOpenAiOptions _opts;
    public int Dimensions => 1536;

    public AzureOpenAiEmbeddingService(HttpClient http, AzureOpenAiOptions opts)
    {
        _http = http;
        _opts = opts;
    }

    public async Task<float[]> EmbedAsync(string text, CancellationToken ct = default)
    {
        var url = $"{_opts.Endpoint.TrimEnd('/')}/openai/deployments/{_opts.Deployment}/embeddings?api-version=2024-02-01";
        var body = new { input = text };
        using var req = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json"),
        };
        req.Headers.Add("api-key", _opts.ApiKey);
        using var res = await _http.SendAsync(req, ct);
        res.EnsureSuccessStatusCode();
        var json = await res.Content.ReadAsStringAsync(ct);
        using var doc = JsonDocument.Parse(json);
        var arr = doc.RootElement.GetProperty("data")[0].GetProperty("embedding");
        var vec = new float[arr.GetArrayLength()];
        for (var i = 0; i < vec.Length; i++) vec[i] = arr[i].GetSingle();
        return vec;
    }
}

public class AzureOpenAiOptions
{
    public string Endpoint { get; set; } = "";
    public string ApiKey { get; set; } = "";
    public string Deployment { get; set; } = "text-embedding-3-small";
}
