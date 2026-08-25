export interface User {
  id: number;
  username: string;
  fullName: string;
  role: 'admin' | 'ops' | 'branch';
  branchId: number | null;
}

export interface Branch {
  id: number;
  code: string;
  name: string;
  region: string;
  isActive: boolean;
}

export interface Category { id: number; name: string; }
export interface Severity { id: number; name: string; slaHours: number; }

export type IncidentStatus = 'new' | 'processing' | 'resolved' | 'closed';
export type DeadlineStatus = 'ok' | 'soon' | 'overdue' | 'done';

export interface Incident {
  id: number;
  code: string;
  branchId: number;
  branchName?: string;
  categoryId: number;
  categoryName?: string;
  severityId: number;
  severityName?: string;
  title: string;
  description: string;
  occurredAt: number;
  reportedAt: number;
  deadlineAt: number;
  status: IncidentStatus;
  assignee: string;
  resolutionNote: string;
  sourceType: 'form' | 'word';
  sourceFileName?: string | null;
  duplicateGroupId?: number | null;
  deadlineStatus: DeadlineStatus;
  deadlineLate: boolean;
  hoursToDeadline: number;
}

export interface Paged<T> { page: number; pageSize: number; total: number; items: T[]; }

export interface DuplicateGroup {
  id: number;
  masterId: number;
  similarity: number;
  status: 'pending' | 'confirmed' | 'rejected';
  createdAt: number;
  members: Incident[];
  master?: Incident;
}

export interface UploadParsedItem {
  title: string;
  description: string;
  categoryId: number;
  severityId: number;
  occurredAt: number | null;
  _timeCell?: string;
}

export interface UploadParseResult {
  fileName: string;
  branchId: number;
  branchName?: string;
  mode: 'table' | 'paragraph';
  paragraphCount: number;
  tableCount: number;
  items: UploadParsedItem[];
}

export interface SimilarMatch { incident: Incident; score: number; }

export interface CreateIncidentResult {
  incident: Incident;
  similarIncidents: SimilarMatch[];
  duplicateGroup: DuplicateGroup | null;
}

export interface DashboardSummary {
  total: number;
  newCount: number;
  processingCount: number;
  resolvedCount: number;
  overdueCount: number;
  soonCount: number;
  pendingDuplicateGroups: number;
  byCategory: { name: string; count: number }[];
  topBranches: { branchId: number; branchName: string; count: number; overdue: number }[];
  recent: Incident[];
}
