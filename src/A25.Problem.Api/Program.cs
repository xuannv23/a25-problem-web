using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using A25.Problem.Api.Data;
using A25.Problem.Api.Services;

var builder = WebApplication.CreateBuilder(args);

// ---------- EF Core (SQLite cho MVP; đổi sang SQL Server/PostgreSQL khi triển khai thật) ----------
builder.Services.AddDbContext<AppDbContext>(opt =>
    opt.UseSqlite(builder.Configuration.GetConnectionString("Default") ?? "Data Source=a25-problem.db"));

// ---------- Cấu hình nghiệp vụ ----------
var jwtOptions = builder.Configuration.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwtOptions.Secret)) jwtOptions.Secret = "change-me-in-production-please-32chars-min!";
builder.Services.AddSingleton(jwtOptions);

var dupOptions = builder.Configuration.GetSection("DuplicateDetection").Get<DuplicateDetectionOptions>() ?? new DuplicateDetectionOptions();
builder.Services.AddSingleton(dupOptions);

var deadlineService = new DeadlineService
{
    SoonThresholdHours = builder.Configuration.GetValue("Deadline:SoonHours", 24),
};
builder.Services.AddSingleton(deadlineService);

builder.Services.AddSingleton<DuplicateDetectionService>();
builder.Services.AddSingleton<WordDocxParserService>();
builder.Services.AddSingleton<ExcelExportService>();

// Engine nhận diện trùng lặp: mặc định chạy nội bộ (hash embedding).
// Khi có Azure OpenAI, đổi thành AzureOpenAiEmbeddingService + cấu hình trong appsettings.
builder.Services.AddSingleton<IEmbeddingService, LocalHashEmbeddingService>();
// builder.Services.AddHttpClient<AzureOpenAiEmbeddingService>(); // bật khi dùng cloud AI

// ---------- Controllers + Swagger ----------
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "A25 Problem API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } },
            Array.Empty<string>()
        },
    });
});

// ---------- JWT Authentication ----------
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opt =>
    {
        opt.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidAudience = jwtOptions.Audience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Secret)),
        };
    });
builder.Services.AddAuthorization();

// Khi frontend tách origin (dev), bật CORS; deploy cùng origin thì không cần.
builder.Services.AddCors(c => c.AddDefaultPolicy(p =>
    p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

// ---------- Khởi tạo DB + seed ----------
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.EnsureCreatedAsync();
    await DbSeeder.SeedAsync(db);
}

app.UseSwagger();
app.UseSwaggerUI();

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapGet("/api/health", () => Results.Ok(new { ok = true, runtime = "dotnet", time = DateTime.UtcNow }));

app.Run();
