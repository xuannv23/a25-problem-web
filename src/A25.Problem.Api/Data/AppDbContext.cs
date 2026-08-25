using Microsoft.EntityFrameworkCore;
using A25.Problem.Api.Domain;

namespace A25.Problem.Api.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Branch> Branches => Set<Branch>();
    public DbSet<User> Users => Set<User>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<SeverityLevel> Severities => Set<SeverityLevel>();
    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<DuplicateGroup> DuplicateGroups => Set<DuplicateGroup>();
    public DbSet<UploadLog> UploadLogs => Set<UploadLog>();
    public DbSet<Setting> Settings => Set<Setting>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Branch>().HasIndex(x => x.Code).IsUnique();
        b.Entity<User>().HasIndex(x => x.Username).IsUnique();
        b.Entity<Incident>().HasIndex(x => x.Code).IsUnique();
        b.Entity<Incident>().HasIndex(x => x.BranchId);
        b.Entity<Incident>().HasIndex(x => x.Status);
        b.Entity<Incident>().HasIndex(x => x.DeadlineAt);
        b.Entity<Setting>().Property(x => x.Key).ValueGeneratedNever();
    }
}
