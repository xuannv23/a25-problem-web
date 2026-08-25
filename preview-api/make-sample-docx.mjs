// Tạo file .docx mẫu (dạng bảng giao ban) để kiểm thử upload
import JSZip from 'jszip';
import fs from 'node:fs';

function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
const p = (text) => `<w:p><w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;

const rows = [
  ['STT', 'Nội dung sự cố', 'Thời gian', 'Ghi chú xử lý'],
  ['1', 'Điều hòa phòng 405 không mát, khách yêu cầu đổi phòng', '06:30 25/08/2026', 'Đã đổi phòng 407 cho khách'],
  ['2', 'Rò rỉ nước nhà vệ sinh phòng 302 chảy xuống tầng dưới', '07:15 25/08/2026', 'Đã khóa van nước, chờ bảo trì'],
  ['3', 'Wifi tầng 3 chập chờn, khách phản ánh không vào được mạng', '08:00', 'Đã khởi động lại modem, theo dõi thêm'],
];

const tbl = `<w:tbl><w:tblPr><w:tblBorders/></w:tblPr>${rows.map(r =>
  `<w:tr>${r.map(c => `<w:tc><w:tcPr/><w:p><w:r><w:t xml:space="preserve">${esc(c)}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr>`
).join('')}</w:tbl>`;

const body = p('BÁO CÁO GIAO BAN CA SÁNG — CHI NHÁNH 001') + p('Ngày 25/08/2026') + tbl + p('Người lập báo cáo: Lễ tân ca sáng');

const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;

const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const zip = new JSZip();
zip.file('[Content_Types].xml', contentTypes);
zip.file('_rels/.rels', rels);
zip.file('word/document.xml', documentXml);

const buf = await zip.generateAsync({ type: 'nodebuffer' });
const out = process.argv[2] || 'sample-giao-ban.docx';
fs.writeFileSync(out, buf);
console.log('Đã tạo', out, buf.length, 'bytes');
