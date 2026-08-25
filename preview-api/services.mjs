// services.mjs — nghiệp vụ cốt lõi: SLA/quá hạn, nhận diện trùng lặp, đọc Word, xuất Excel
// Preview runtime — logic tương đương backend .NET (src/A25.Problem.Api/Services)
import JSZip from 'jszip';
import ExcelJS from 'exceljs';

// ============================================================
// 1) Tiện ích thời gian & trạng thái hạn xử lý (SLA)
// ============================================================
export const DEADLINE_STATUS = { OK: 'ok', SOON: 'soon', OVERDUE: 'overdue', DONE: 'done' };

export function deadlineInfo(incident, at = Date.now()) {
  const closedStates = ['resolved', 'closed'];
  const deadlineAt = incident.deadlineAt;
  if (closedStates.includes(incident.status)) {
    const late = incident.resolvedAt ? incident.resolvedAt > deadlineAt : at > deadlineAt;
    return { status: DEADLINE_STATUS.DONE, late, hoursLeft: 0 };
  }
  const hoursLeft = (deadlineAt - at) / 3_600_000;
  if (hoursLeft < 0) return { status: DEADLINE_STATUS.OVERDUE, late: true, hoursLeft };
  if (hoursLeft <= 24) return { status: DEADLINE_STATUS.SOON, late: false, hoursLeft };
  return { status: DEADLINE_STATUS.OK, late: false, hoursLeft };
}

// ============================================================
// 2) Nhận diện trùng lặp — chuẩn hóa tiếng Việt + TF-IDF cosine + bigram Dice
//    (Tương đương LocalSimilarityEngine trong .NET; IEmbeddingService có thể
//     thay bằng Azure OpenAI embedding ở môi trường thật)
// ============================================================
const STOPWORDS = new Set([
  'và', 'của', 'là', 'có', 'không', 'được', 'bị', 'đã', 'đang', 'cho', 'với', 'này', 'kia',
  'một', 'các', 'những', 'trong', 'ngoài', 'trên', 'dưới', 'tại', 'ở', 'từ', 'đến', 'khi',
  'rất', 'quá', 'nên', 'nhưng', 'thì', 'ra', 'vào', 'lên', 'xuống', 'phòng', 'tầng',
]);

export function normalizeText(s = '') {
  return s.toLowerCase()
    .replace(/[0-9]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(s) {
  return normalizeText(s).split(' ').filter(w => w.length > 1 && !STOPWORDS.has(w));
}

function charBigrams(s) {
  const t = normalizeText(s).replace(/\s/g, '');
  const set = new Set();
  for (let i = 0; i < t.length - 1; i++) set.add(t.slice(i, i + 2));
  return set;
}

function diceCoefficient(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}

// IDF toàn cục tính trên tập sự cố hiện có
function buildIdf(incidents) {
  const df = new Map();
  for (const it of incidents) {
    const toks = new Set(tokenize(`${it.title} ${it.description}`));
    for (const t of toks) df.set(t, (df.get(t) || 0) + 1);
  }
  const N = Math.max(1, incidents.length);
  const idf = new Map();
  for (const [t, f] of df) idf.set(t, Math.log((N + 1) / (f + 1)) + 1);
  return idf;
}

function tfidfVector(text, idf) {
  const vec = new Map();
  const toks = tokenize(text);
  for (const t of toks) {
    if (!idf.has(t)) continue;
    vec.set(t, (vec.get(t) || 0) + idf.get(t));
  }
  // chuẩn hóa
  let norm = 0;
  for (const v of vec.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (const [k, v] of vec) vec.set(k, v / norm);
  return vec;
}

function cosine(a, b) {
  let dot = 0;
  for (const [k, v] of a) if (b.has(k)) dot += v * b.get(k);
  return dot;
}

/** Điểm tương đồng 0..1 kết hợp TF-IDF cosine (ngữ nghĩa từ khóa) + bigram Dice (chính tả). */
export function similarityScore(textA, textB, idf) {
  const cos = cosine(tfidfVector(textA, idf), tfidfVector(textB, idf));
  const dice = diceCoefficient(charBigrams(textA), charBigrams(textB));
  return Math.min(1, 0.65 * cos + 0.35 * dice);
}

const SIM_THRESHOLD = 0.52;   // ngưỡng nghi ngờ trùng (cấu hình được)
const TIME_WINDOW_DAYS = 30;  // cửa sổ thời gian xem xét trùng

/**
 * Tìm các sự cố nghi ngờ trùng với sự cố mới.
 * Trả về [{incident, score}] sắp xếp theo score giảm dần.
 */
export function findDuplicates(newInc, incidents, threshold = SIM_THRESHOLD) {
  const idf = buildIdf([...incidents, newInc]);
  const newText = `${newInc.title} ${newInc.description}`;
  const matches = [];
  for (const it of incidents) {
    if (it.id === newInc.id) continue;
    if (['resolved', 'closed'].includes(it.status)) continue; // chỉ so với sự cố đang mở
    // cửa sổ thời gian
    const daysApart = Math.abs(it.reportedAt - newInc.reportedAt) / 86_400_000;
    if (daysApart > TIME_WINDOW_DAYS) continue;
    // lọc nhanh theo rule: cùng chi nhánh HOẶC cùng nhóm sự cố
    if (it.branchId !== newInc.branchId && it.categoryId !== newInc.categoryId) continue;
    const score = similarityScore(newText, `${it.title} ${it.description}`, idf);
    if (score >= threshold) matches.push({ incident: it, score });
  }
  matches.sort((a, b) => b.score - a.score);
  return matches;
}

// ============================================================
// 3) Đọc file Word (.docx) — trích xuất sự cố
// ============================================================
function stripXml(s) {
  return s
    .replace(/<w:tab[^>]*\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractDocumentModel(xml) {
  const paragraphs = [];
  const tables = [];
  // bắt đoạn văn (ngoài bảng) và bảng theo thứ tự xuất hiện
  const pRegex = /<w:p\b[\s\S]*?<\/w:p>/g;
  for (const m of xml.matchAll(pRegex)) {
    const text = stripXml(m[0]).replace(/\n+/g, ' ').trim();
    if (text) paragraphs.push(text);
  }
  const tblRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>/g;
  for (const tm of xml.matchAll(tblRegex)) {
    const rows = [];
    for (const rm of tm[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
      const cells = [];
      for (const cm of rm[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
        cells.push(stripXml(cm[0]).replace(/\s+/g, ' ').trim());
      }
      rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  return { paragraphs, tables };
}

function looksLikeDate(s) {
  return /\b(\d{1,2}[\/\-.]\d{1,2}([\/\-.]\d{2,4})?|\d{1,2}:\d{2})\b/.test(s);
}

function parseDateLoose(s) {
  const m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  const d = new Date(year, +m[2] - 1, +m[1], 8, 0, 0);
  return isNaN(d.getTime()) ? null : d.getTime();
}

const CATEGORY_HINTS = [
  { id: 1, keys: ['điện', 'aptomat', 'chập điện', 'mất điện', 'bóng đèn', 'ổ cắm'] },
  { id: 2, keys: ['nước', 'rò', 'ống', 'vòi', 'bơm', 'thấm', 'máy nước nóng'] },
  { id: 3, keys: ['mạng', 'wifi', 'internet', 'it', 'máy tính', 'modem', 'truyền hình'] },
  { id: 4, keys: ['điều hòa', 'tivi', 'tủ lạnh', 'khóa', 'thang máy', 'nội thất', 'giường'] },
  { id: 5, keys: ['cháy', 'khói', 'pccc', 'thoát hiểm', 'an ninh', 'camera'] },
  { id: 6, keys: ['thái độ', 'phục vụ', 'phản ánh', 'góp ý', 'nhân viên'] },
];

function guessCategory(text) {
  const t = text.toLowerCase();
  for (const c of CATEGORY_HINTS) if (c.keys.some(k => t.includes(k))) return c.id;
  return 7;
}

function guessSeverity(text) {
  const t = text.toLowerCase();
  if (/(khẩn cấp|cháy|chập điện|nguy hiểm|ngay lập tức)/.test(t)) return 1;
  if (/(không hoạt động|mất|không mát|không lạnh|rò rỉ|kêu)/.test(t)) return 2;
  if (/(chập chờn|yếu|kẹt|nhấp nháy)/.test(t)) return 3;
  return 4;
}

/**
 * Phân tích file .docx → danh sách sự cố dự kiến (để người dùng xác nhận).
 * Hỗ trợ 2 dạng: bảng sự cố (có dòng tiêu đề) và đoạn văn tự do.
 */
export async function parseDocx(buffer, meta = {}) {
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file('word/document.xml');
  if (!entry) throw new Error('File không phải .docx hợp lệ (thiếu word/document.xml)');
  const xml = await entry.async('string');
  const { paragraphs, tables } = extractDocumentModel(xml);
  const items = [];
  let mode = 'paragraph';

  // Dạng 1: bảng có header chứa từ khóa sự cố
  for (const rows of tables) {
    if (rows.length < 2) continue;
    const header = rows[0].map(c => c.toLowerCase()).join(' | ');
    const isIncidentTable = /(sự cố|nội dung|mô tả|tiêu đề)/.test(header);
    if (!isIncidentTable) continue;
    mode = 'table';
    const colOf = (...kw) => rows[0].findIndex(c => kw.some(k => c.toLowerCase().includes(k)));
    const cTitle = colOf('sự cố', 'nội dung', 'tiêu đề', 'mô tả');
    const cTime = colOf('thời gian', 'giờ', 'ngày');
    const cNote = colOf('ghi chú', 'xử lý', 'tình trạng');
    for (const r of rows.slice(1)) {
      const title = (r[Math.max(0, cTitle)] || '').trim();
      if (!title || /^(stt|tt)$/i.test(title)) continue;
      if (/^\d+$/.test(title) && r.length > 1) {
        // cột đầu là STT → tiêu đề ở cột kế
        const t2 = (r[1] || '').trim();
        if (!t2) continue;
        items.push(buildItem(t2, r[2] || '', cTime > 0 ? r[cTime] : ''));
        continue;
      }
      items.push(buildItem(title, cNote > 0 ? r[cNote] : '', cTime > 0 ? r[cTime] : ''));
    }
  }

  // Dạng 2: đoạn văn tự do
  if (mode === 'paragraph') {
    const numbered = /^\s*(\d{1,3})[.)]\s*(.+)/;
    for (const p of paragraphs) {
      if (/giao ban|báo cáo|chi nhánh|cộng hòa|độc lập|kính gửi/i.test(p) && p.length < 80) continue;
      const m = p.match(numbered);
      const text = m ? m[2] : p;
      if (text.length < 10) continue;
      const parts = text.split(/[-–:](.+)/);
      const title = (parts[0] || text).trim();
      const desc = parts[1] ? parts[1].trim() : text;
      items.push(buildItem(title.slice(0, 160), desc, ''));
      if (items.length >= 30) break;
    }
  }

  function buildItem(title, description, timeCell) {
    const fullText = `${title} ${description}`;
    return {
      title: title.slice(0, 200),
      description: (description || '').slice(0, 1000),
      categoryId: guessCategory(fullText),
      severityId: guessSeverity(fullText),
      occurredAt: looksLikeDate(timeCell) ? parseDateLoose(timeCell) : null,
      _timeCell: timeCell || '',
    };
  }

  return {
    mode,
    paragraphCount: paragraphs.length,
    tableCount: tables.length,
    items,
    branchCode: meta.branchCode || null,
  };
}

// ============================================================
// 4) Xuất Excel (exceljs) — 4 loại báo cáo
// ============================================================
const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };

function styleSheet(ws, widths) {
  ws.views = [{ state: 'frozen', ySplit: 2 }];
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const r1 = ws.getRow(1);
  r1.font = { bold: true, size: 14, color: { argb: 'FF1F4E79' } };
  const r2 = ws.getRow(2);
  r2.eachCell(c => { c.fill = HEADER_FILL; c.font = HEADER_FONT; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = { bottom: { style: 'thin' } }; });
  r2.height = 28;
}

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const STATUS_VI = { new: 'Mới', processing: 'Đang xử lý', resolved: 'Đã xử lý', closed: 'Đã đóng' };
const DEADLINE_VI = { ok: 'Trong hạn', soon: 'Sắp tới hạn', overdue: 'Quá hạn', done: 'Hoàn thành' };

export async function exportIncidentsExcel({ type = 'all', incidents, branches, categories, severities, duplicateGroups, filters = {} }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'A25 Problem System';
  const branchName = id => branches.find(b => b.id === id)?.name || '';
  const catName = id => categories.find(c => c.id === id)?.name || '';
  const sevName = id => severities.find(s => s.id === id)?.name || '';

  const addIncidentSheet = (ws, rows, title) => {
    ws.addRow([title]);
    ws.addRow(['Mã SC', 'Chi nhánh', 'Tiêu đề', 'Nhóm', 'Mức độ', 'Thời điểm xảy ra', 'Ghi nhận', 'Hạn xử lý', 'Trạng thái', 'Hạn xử lý (đánh giá)', 'Người phụ trách', 'Ghi chú xử lý']);
    styleSheet(ws, [11, 26, 40, 13, 11, 17, 17, 17, 13, 14, 18, 25]);
    for (const it of rows) {
      const dl = deadlineInfo(it);
      ws.addRow([
        it.code, branchName(it.branchId), it.title, catName(it.categoryId), sevName(it.severityId),
        fmtDate(it.occurredAt), fmtDate(it.reportedAt), fmtDate(it.deadlineAt),
        STATUS_VI[it.status] || it.status, dl.status === 'done' ? (dl.late ? 'Xong (muộn)' : 'Hoàn thành') : DEADLINE_VI[dl.status],
        it.assignee || '', it.resolutionNote || '',
      ]);
    }
  };

  let filtered = incidents.slice();
  if (filters.branchId) filtered = filtered.filter(i => i.branchId === +filters.branchId);
  if (filters.from) filtered = filtered.filter(i => i.reportedAt >= +filters.from);
  if (filters.to) filtered = filtered.filter(i => i.reportedAt <= +filters.to);

  if (type === 'overdue') {
    filtered = filtered.filter(i => deadlineInfo(i).status === DEADLINE_STATUS.OVERDUE);
    const ws = wb.addWorksheet('Sự cố quá hạn');
    addIncidentSheet(ws, filtered, `DANH SÁCH SỰ CỐ QUÁ HẠN (xuất lúc ${fmtDate(Date.now())})`);
  } else if (type === 'duplicates') {
    const ws = wb.addWorksheet('Nhóm trùng lặp');
    ws.addRow([`BÁO CÁO NHÓM SỰ CỐ TRÙNG LẶP (xuất lúc ${fmtDate(Date.now())})`]);
    ws.addRow(['Mã nhóm', 'Sự cố gốc', 'Sự cố nghi trùng', 'Chi nhánh', 'Điểm tương đồng', 'Trạng thái nhóm']);
    styleSheet(ws, [10, 14, 14, 26, 16, 14]);
    for (const g of duplicateGroups) {
      const members = incidents.filter(i => i.duplicateGroupId === g.id);
      const master = incidents.find(i => i.id === g.masterId);
      for (const m of members.filter(m => m.id !== g.masterId)) {
        ws.addRow([g.id, master?.code || '', m.code, branchName(m.branchId), `${(g.similarity * 100).toFixed(0)}%`, g.status === 'pending' ? 'Chờ xác nhận' : g.status === 'confirmed' ? 'Đã gộp' : 'Không trùng']);
      }
    }
  } else if (type === 'branch-summary') {
    const ws = wb.addWorksheet('Tổng hợp chi nhánh');
    ws.addRow(['TỔNG HỢP SỰ CỐ THEO CHI NHÁNH']);
    ws.addRow(['Mã CN', 'Chi nhánh', 'Khu vực', 'Tổng sự cố', 'Mới', 'Đang xử lý', 'Đã xử lý/đóng', 'Quá hạn', 'Sắp tới hạn']);
    styleSheet(ws, [9, 28, 15, 11, 8, 13, 15, 10, 13]);
    for (const b of branches) {
      const list = filtered.filter(i => i.branchId === b.id);
      if (!list.length && filters.branchId) continue;
      ws.addRow([
        b.code, b.name, b.region, list.length,
        list.filter(i => i.status === 'new').length,
        list.filter(i => i.status === 'processing').length,
        list.filter(i => ['resolved', 'closed'].includes(i.status)).length,
        list.filter(i => deadlineInfo(i).status === 'overdue').length,
        list.filter(i => deadlineInfo(i).status === 'soon').length,
      ]);
    }
  } else {
    const ws = wb.addWorksheet('Danh sách sự cố');
    addIncidentSheet(ws, filtered, `DANH SÁCH SỰ CỐ GIAO BAN (xuất lúc ${fmtDate(Date.now())})`);
  }

  return wb.xlsx.writeBuffer();
}
