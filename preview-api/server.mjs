// server.mjs — Preview API runtime (sandbox demo) cho hệ thống sự cố giao ban A25.
// API contract giống hệt backend .NET chính thức: src/A25.Problem.Api
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import { db, persistDebounced, nextId, SEVERITIES, CATEGORIES } from './db.mjs';
import {
  deadlineInfo, findDuplicates, parseDocx, exportIncidentsExcel, normalizeText,
} from './services.mjs';

const PORT = +(process.env.PORT || 3000);
const app = express();
app.use(express.json({ limit: '2mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ---------- Auth đơn giản (demo): token = base64(user payload).hmac ----------
const SECRET = process.env.A25_SECRET || 'a25-preview-secret';
function signToken(user) {
  const payload = Buffer.from(JSON.stringify({ uid: user.id, role: user.role, branchId: user.branchId, exp: Date.now() + 8 * 3600_000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function readToken(token) {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (sig !== expect) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}
function auth(req, res, next) {
  const data = readToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  if (!data) return res.status(401).json({ error: 'Chưa đăng nhập hoặc phiên hết hạn' });
  req.user = data;
  next();
}

const incidentDto = (it) => {
  const d = db();
  const dl = deadlineInfo(it);
  return {
    ...it,
    branchName: d.branches.find(b => b.id === it.branchId)?.name || '',
    branchCode: d.branches.find(b => b.id === it.branchId)?.code || '',
    categoryName: d.categories.find(c => c.id === it.categoryId)?.name || '',
    severityName: d.severities.find(s => s.id === it.severityId)?.name || '',
    deadlineStatus: dl.status,
    deadlineLate: dl.late,
    hoursToDeadline: Math.round(dl.hoursLeft * 10) / 10,
  };
};

// ================= AUTH =================
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = db().users.find(u => u.username === username && u.password === password);
  if (!user) return res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
  const token = signToken(user);
  res.json({ token, user: { id: user.id, username: user.username, fullName: user.fullName, role: user.role, branchId: user.branchId } });
});

app.get('/api/auth/me', auth, (req, res) => {
  const u = db().users.find(x => x.id === req.user.uid);
  res.json({ id: u?.id, username: u?.username, fullName: u?.fullName, role: u?.role, branchId: u?.branchId });
});

// ================= DANH MỤC =================
app.get('/api/branches', (req, res) => res.json(db().branches.filter(b => b.isActive)));
app.get('/api/categories', (req, res) => res.json(db().categories));
app.get('/api/severities', (req, res) => res.json(db().severities));

// ================= SỰ CỐ =================
app.get('/api/incidents', auth, (req, res) => {
  const q = req.query;
  let list = db().incidents.slice().sort((a, b) => b.reportedAt - a.reportedAt);
  if (q.branchId) list = list.filter(i => i.branchId === +q.branchId);
  if (q.categoryId) list = list.filter(i => i.categoryId === +q.categoryId);
  if (q.severityId) list = list.filter(i => i.severityId === +q.severityId);
  if (q.status) list = list.filter(i => i.status === q.status);
  if (q.deadline) list = list.filter(i => deadlineInfo(i).status === q.deadline);
  if (q.q) {
    const kw = normalizeText(q.q);
    list = list.filter(i => normalizeText(`${i.code} ${i.title} ${i.description}`).includes(kw));
  }
  const page = Math.max(1, +(q.page || 1));
  const pageSize = Math.min(100, +(q.pageSize || 20));
  const total = list.length;
  const items = list.slice((page - 1) * pageSize, page * pageSize).map(incidentDto);
  res.json({ page, pageSize, total, items });
});

app.get('/api/incidents/:id', auth, (req, res) => {
  const it = db().incidents.find(i => i.id === +req.params.id);
  if (!it) return res.status(404).json({ error: 'Không tìm thấy sự cố' });
  res.json(incidentDto(it));
});

// Tạo sự cố — tự động kiểm tra trùng lặp, trả về danh sách nghi ngờ trùng
app.post('/api/incidents', auth, (req, res) => {
  const d = db();
  const b = req.body || {};
  if (!b.title?.trim()) return res.status(400).json({ error: 'Thiếu tiêu đề sự cố' });
  const branchId = req.user.role === 'branch' && req.user.branchId ? req.user.branchId : (+b.branchId || 1);
  const severity = d.severities.find(s => s.id === +b.severityId) || SEVERITIES[2];
  const nowTs = Date.now();
  const reportedAt = +b.reportedAt || nowTs;
  const it = {
    id: nextId('incident'),
    code: '',
    branchId,
    categoryId: +b.categoryId || 7,
    severityId: severity.id,
    title: b.title.trim().slice(0, 200),
    description: (b.description || '').trim().slice(0, 1000),
    occurredAt: +b.occurredAt || reportedAt - 3600_000,
    reportedAt,
    deadlineAt: reportedAt + severity.slaHours * 3600_000,
    status: 'new',
    assignee: b.assignee || '',
    resolutionNote: '',
    sourceType: b.sourceType || 'form',
    sourceFileName: b.sourceFileName || null,
    createdById: req.user.uid,
    createdAt: nowTs,
    resolvedAt: null,
    duplicateGroupId: null,
  };
  it.code = `SC-${String(it.id).padStart(5, '0')}`;

  // Kiểm tra trùng lặp trước khi lưu
  const matches = findDuplicates(it, d.incidents);
  let duplicateGroup = null;
  if (matches.length) {
    const master = matches[0].incident;
    if (master.duplicateGroupId) {
      duplicateGroup = d.duplicateGroups.find(g => g.id === master.duplicateGroupId && g.status === 'pending');
      if (duplicateGroup) {
        it.duplicateGroupId = duplicateGroup.id;
        duplicateGroup.similarity = Math.max(duplicateGroup.similarity, matches[0].score);
      }
    }
    if (!duplicateGroup) {
      duplicateGroup = {
        id: nextId('duplicateGroup'), masterId: master.id,
        similarity: matches[0].score, status: 'pending',
        confirmedById: null, confirmedAt: null, createdAt: nowTs,
      };
      d.duplicateGroups.push(duplicateGroup);
      master.duplicateGroupId = duplicateGroup.id;
      it.duplicateGroupId = duplicateGroup.id;
    }
  }

  d.incidents.push(it);
  persistDebounced();
  res.status(201).json({
    incident: incidentDto(it),
    similarIncidents: matches.slice(0, 5).map(m => ({ incident: incidentDto(m.incident), score: Math.round(m.score * 100) / 100 })),
    duplicateGroup,
  });
});

// Cập nhật sự cố (trạng thái, người phụ trách, ghi chú xử lý...)
app.put('/api/incidents/:id', auth, (req, res) => {
  const d = db();
  const it = d.incidents.find(i => i.id === +req.params.id);
  if (!it) return res.status(404).json({ error: 'Không tìm thấy sự cố' });
  const b = req.body || {};
  const closable = ['resolved', 'closed'];
  if (b.status && ['new', 'processing', 'resolved', 'closed'].includes(b.status)) {
    if (closable.includes(b.status) && !closable.includes(it.status)) it.resolvedAt = Date.now();
    it.status = b.status;
  }
  if (b.assignee !== undefined) it.assignee = b.assignee;
  if (b.resolutionNote !== undefined) it.resolutionNote = b.resolutionNote;
  if (b.severityId && d.severities.some(s => s.id === +b.severityId)) {
    it.severityId = +b.severityId;
    it.deadlineAt = it.reportedAt + d.severities.find(s => s.id === it.severityId).slaHours * 3600_000;
  }
  persistDebounced();
  res.json(incidentDto(it));
});

// ================= TRÙNG LẶP =================
app.get('/api/duplicates', auth, (req, res) => {
  const d = db();
  const status = req.query.status || 'pending';
  const groups = d.duplicateGroups
    .filter(g => !status || g.status === status)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(g => ({
      ...g,
      members: d.incidents.filter(i => i.duplicateGroupId === g.id).map(incidentDto),
      master: incidentDto(d.incidents.find(i => i.id === g.masterId) || {}),
    }))
    .filter(g => g.members.length >= 2);
  res.json(groups);
});

app.post('/api/duplicates/:id/confirm', auth, (req, res) => {
  const d = db();
  const g = d.duplicateGroups.find(x => x.id === +req.params.id);
  if (!g) return res.status(404).json({ error: 'Không tìm thấy nhóm trùng lặp' });
  const isDuplicate = !!(req.body || {}).isDuplicate;
  g.status = isDuplicate ? 'confirmed' : 'rejected';
  g.confirmedById = req.user.uid;
  g.confirmedAt = Date.now();
  if (!isDuplicate) {
    // gỡ liên kết, trừ sự cố gốc
    for (const it of d.incidents) if (it.duplicateGroupId === g.id && it.id !== g.masterId) it.duplicateGroupId = null;
  } else {
    // gộp: các sự cố trùng chuyển trạng thái đóng, ghi chú tham chiếu sự cố gốc
    const master = d.incidents.find(i => i.id === g.masterId);
    for (const it of d.incidents) {
      if (it.duplicateGroupId === g.id && it.id !== g.masterId && !['resolved', 'closed'].includes(it.status)) {
        it.status = 'closed';
        it.resolvedAt = Date.now();
        it.resolutionNote = `Gộp với sự cố gốc ${master?.code} (trùng lặp).`;
      }
    }
  }
  persistDebounced();
  res.json({ ok: true, group: g });
});

// ================= UPLOAD WORD =================
app.post('/api/uploads/word-parse', auth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Chưa chọn file' });
    const name = req.file.originalname || '';
    if (!/\.docx$/i.test(name)) return res.status(400).json({ error: 'Chỉ hỗ trợ file .docx (bản xem trước)' });
    const branchId = +(req.body?.branchId || 0) || (req.user.branchId || 1);
    const branch = db().branches.find(b => b.id === branchId);
    const result = await parseDocx(req.file.buffer, { branchCode: branch?.code });
    res.json({ fileName: name, branchId, branchName: branch?.name, ...result });
  } catch (e) {
    res.status(400).json({ error: `Không đọc được file: ${e.message}` });
  }
});

// Xác nhận các sự cố trích xuất được từ Word → tạo hàng loạt (kèm kiểm tra trùng)
app.post('/api/uploads/confirm', auth, (req, res) => {
  const d = db();
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) return res.status(400).json({ error: 'Không có sự cố nào được chọn' });
  const branchId = req.user.role === 'branch' && req.user.branchId ? req.user.branchId : (+b.branchId || 1);
  const created = [];
  const duplicatesFound = [];
  for (const item of items.slice(0, 50)) {
    if (!item.title?.trim()) continue;
    const severity = d.severities.find(s => s.id === +item.severityId) || SEVERITIES[2];
    const nowTs = Date.now();
    const reportedAt = nowTs;
    const it = {
      id: nextId('incident'),
      code: '',
      branchId,
      categoryId: +item.categoryId || 7,
      severityId: severity.id,
      title: item.title.trim().slice(0, 200),
      description: (item.description || '').trim().slice(0, 1000),
      occurredAt: +item.occurredAt || reportedAt - 3600_000,
      reportedAt,
      deadlineAt: reportedAt + severity.slaHours * 3600_000,
      status: 'new',
      assignee: '',
      resolutionNote: '',
      sourceType: 'word',
      sourceFileName: b.fileName || null,
      createdById: req.user.uid,
      createdAt: nowTs,
      resolvedAt: null,
      duplicateGroupId: null,
    };
    it.code = `SC-${String(it.id).padStart(5, '0')}`;
    const matches = findDuplicates(it, d.incidents);
    if (matches.length) {
      duplicatesFound.push({ incidentCode: it.code, matches: matches.slice(0, 3).map(m => ({ code: m.incident.code, title: m.incident.title, score: Math.round(m.score * 100) / 100 })) });
      const master = matches[0].incident;
      let group = master.duplicateGroupId
        ? d.duplicateGroups.find(g => g.id === master.duplicateGroupId && g.status === 'pending')
        : null;
      if (!group) {
        group = { id: nextId('duplicateGroup'), masterId: master.id, similarity: matches[0].score, status: 'pending', confirmedById: null, confirmedAt: null, createdAt: nowTs };
        d.duplicateGroups.push(group);
        master.duplicateGroupId = group.id;
      }
      it.duplicateGroupId = group.id;
    }
    d.incidents.push(it);
    created.push(it);
  }
  d.uploadLogs.push({
    id: nextId('uploadLog'), fileName: b.fileName || '', branchId,
    uploadedById: req.user.uid, uploadedAt: Date.now(), itemCount: created.length,
  });
  persistDebounced();
  res.status(201).json({
    createdCount: created.length,
    created: created.map(incidentDto),
    duplicatesFound,
  });
});

// ================= BÁO CÁO / EXCEL =================
app.get('/api/reports/export', auth, async (req, res) => {
  const d = db();
  const type = req.query.type || 'all';
  try {
    const buffer = await exportIncidentsExcel({
      type,
      incidents: d.incidents,
      branches: d.branches,
      categories: d.categories,
      severities: d.severities,
      duplicateGroups: d.duplicateGroups,
      filters: { branchId: req.query.branchId, from: req.query.from, to: req.query.to },
    });
    const names = { all: 'danh-sach-su-co', overdue: 'su-co-qua-han', duplicates: 'nhom-trung-lap', 'branch-summary': 'tong-hop-chi-nhanh' };
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="a25-${names[type] || 'bao-cao'}-${date}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (e) {
    res.status(500).json({ error: `Lỗi xuất Excel: ${e.message}` });
  }
});

// ================= DASHBOARD =================
app.get('/api/dashboard/summary', auth, (req, res) => {
  const d = db();
  const list = d.incidents;
  const byStatus = s => list.filter(i => i.status === s).length;
  const byDeadline = s => list.filter(i => deadlineInfo(i).status === s).length;
  const pendingGroups = d.duplicateGroups.filter(g => g.status === 'pending').length;
  const byCategory = d.categories.map(c => ({ name: c.name, count: list.filter(i => i.categoryId === c.id).length }));
  const byBranch = [...list.reduce((m, i) => {
    const e = m.get(i.branchId) || { count: 0, overdue: 0 };
    e.count++;
    if (deadlineInfo(i).status === 'overdue') e.overdue++;
    m.set(i.branchId, e);
    return m;
  }, new Map())]
    .map(([branchId, v]) => ({ branchId, branchName: d.branches.find(b => b.id === branchId)?.name || '', ...v }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  res.json({
    total: list.length,
    newCount: byStatus('new'),
    processingCount: byStatus('processing'),
    resolvedCount: byStatus('resolved') + byStatus('closed'),
    overdueCount: byDeadline('overdue'),
    soonCount: byDeadline('soon'),
    pendingDuplicateGroups: pendingGroups,
    byCategory,
    topBranches: byBranch,
    recent: list.slice().sort((a, b) => b.reportedAt - a.reportedAt).slice(0, 8).map(incidentDto),
  });
});

// ================= HEALTH =================
app.get('/api/health', (req, res) => res.json({ ok: true, runtime: 'node-preview', time: new Date().toISOString() }));

app.use('/api', (req, res) => res.status(404).json({ error: 'Không tìm thấy API' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, '0.0.0.0', () => {
  db(); // seed nếu chưa có data.json
  console.log(`[preview-api] đang chạy tại http://0.0.0.0:${PORT}`);
});
