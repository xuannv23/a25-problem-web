using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using A25.Problem.Api.Data;
using A25.Problem.Api.Domain;
using A25.Problem.Api.Dtos;
using A25.Problem.Api.Services;

namespace A25.Problem.Api.Controllers;

public class JwtOptions
{
    public string Secret { get; set; } = "";
    public string Issuer { get; set; } = "a25-problem-api";
    public string Audience { get; set; } = "a25-problem-web";
    public int ExpiresHours { get; set; } = 8;
}

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly JwtOptions _jwt;

    public AuthController(AppDbContext db, JwtOptions jwt)
    {
        _db = db;
        _jwt = jwt;
    }

    [HttpPost("login")]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest req)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username == req.Username && u.IsActive);
        if (user is null || !PasswordHasher.Verify(req.Password, user.PasswordHash))
            return Unauthorized(new { error = "Sai tên đăng nhập hoặc mật khẩu" });

        var token = CreateToken(user);
        var roleName = user.Role switch
        {
            UserRole.Admin => "admin",
            UserRole.Ops => "ops",
            _ => "branch",
        };
        return Ok(new LoginResponse(token, new UserDto(user.Id, user.Username, user.FullName, roleName, user.BranchId)));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserDto>> Me()
    {
        var id = int.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "0");
        var u = await _db.Users.FindAsync(id);
        if (u is null) return Unauthorized();
        var roleName = u.Role switch { UserRole.Admin => "admin", UserRole.Ops => "ops", _ => "branch" };
        return Ok(new UserDto(u.Id, u.Username, u.FullName, roleName, u.BranchId));
    }

    private string CreateToken(User user)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.Secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim(ClaimTypes.Role, user.Role.ToString()),
            new Claim("branchId", user.BranchId?.ToString() ?? ""),
        };
        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: DateTime.UtcNow.AddHours(_jwt.ExpiresHours),
            signingCredentials: creds);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
