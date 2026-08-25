import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  Branch, Category, Severity, Incident, Paged, DuplicateGroup,
  UploadParseResult, CreateIncidentResult, DashboardSummary, User,
} from './models';

export interface IncidentFilter {
  branchId?: number; categoryId?: number; severityId?: number;
  status?: string; deadline?: string; q?: string; page?: number; pageSize?: number;
}

export interface IncidentInput {
  branchId?: number; categoryId: number; severityId: number;
  title: string; description: string; occurredAt?: number;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  // Auth
  login(username: string, password: string): Observable<{ token: string; user: User }> {
    return this.http.post<{ token: string; user: User }>('/api/auth/login', { username, password });
  }
  me(): Observable<User> { return this.http.get<User>('/api/auth/me'); }

  // Danh mục
  branches(): Observable<Branch[]> { return this.http.get<Branch[]>('/api/branches'); }
  categories(): Observable<Category[]> { return this.http.get<Category[]>('/api/categories'); }
  severities(): Observable<Severity[]> { return this.http.get<Severity[]>('/api/severities'); }

  // Sự cố
  incidents(f: IncidentFilter): Observable<Paged<Incident>> {
    let p = new HttpParams();
    Object.entries(f).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v)); });
    return this.http.get<Paged<Incident>>('/api/incidents', { params: p });
  }
  incident(id: number): Observable<Incident> { return this.http.get<Incident>(`/api/incidents/${id}`); }
  createIncident(data: IncidentInput): Observable<CreateIncidentResult> {
    return this.http.post<CreateIncidentResult>('/api/incidents', data);
  }
  updateIncident(id: number, data: Partial<Pick<Incident, 'status' | 'assignee' | 'resolutionNote' | 'severityId'>>): Observable<Incident> {
    return this.http.put<Incident>(`/api/incidents/${id}`, data);
  }

  // Trùng lặp
  duplicates(status = 'pending'): Observable<DuplicateGroup[]> {
    return this.http.get<DuplicateGroup[]>('/api/duplicates', { params: { status } });
  }
  confirmDuplicate(id: number, isDuplicate: boolean): Observable<unknown> {
    return this.http.post(`/api/duplicates/${id}/confirm`, { isDuplicate });
  }

  // Upload Word
  parseWord(file: File, branchId: number): Observable<UploadParseResult> {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('branchId', String(branchId));
    return this.http.post<UploadParseResult>('/api/uploads/word-parse', fd);
  }
  confirmUpload(branchId: number, fileName: string, items: UploadParseResult['items']): Observable<{ createdCount: number; created: Incident[]; duplicatesFound: { incidentCode: string; matches: { code: string; title: string; score: number }[] }[] }> {
    return this.http.post<{ createdCount: number; created: Incident[]; duplicatesFound: { incidentCode: string; matches: { code: string; title: string; score: number }[] }[] }>('/api/uploads/confirm', { branchId, fileName, items });
  }

  // Báo cáo
  exportUrl(type: string, extra: Record<string, string | number | undefined> = {}): string {
    const p = new URLSearchParams({ type });
    Object.entries(extra).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
    return `/api/reports/export?${p.toString()}`;
  }

  dashboard(): Observable<DashboardSummary> { return this.http.get<DashboardSummary>('/api/dashboard/summary'); }
}
