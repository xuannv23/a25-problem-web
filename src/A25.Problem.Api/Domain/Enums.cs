namespace A25.Problem.Api.Domain;

public enum IncidentStatus
{
    New = 0,
    Processing = 1,
    Resolved = 2,
    Closed = 3,
}

public enum IncidentSource
{
    Form = 0,
    WordUpload = 1,
}

public enum DeadlineState
{
    Ok = 0,
    Soon = 1,
    Overdue = 2,
    Done = 3,
}

public enum DuplicateGroupStatus
{
    Pending = 0,
    Confirmed = 1,
    Rejected = 2,
}

public enum UserRole
{
    Branch = 0,
    Ops = 1,
    Admin = 2,
}
