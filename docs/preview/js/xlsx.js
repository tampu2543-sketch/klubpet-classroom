// สร้างไฟล์ Excel ที่จัดรูปแบบแล้วในเครื่องของครู ข้อมูลเด็กไม่ถูกส่งไปที่อื่น

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const ISO_TIME = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/;
const HEADER_ROW = 4;

// ลำดับใน cellXfs ข้างล่าง สามตัวท้ายคือแถวขาว แถวสีใช้เลขถัดไป
const CELL = { title: 1, note: 2, header: 3, text: 4, number: 6, time: 8 };

function xlsxStyles() {
  const font = (size, color, bold) => `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Tahoma"/></font>`;
  const fill = (color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/></patternFill></fill>`;
  const border = ['left', 'right', 'top', 'bottom'].map((side) => `<${side} style="thin"><color rgb="FFE3D3B0"/></${side}>`).join('');
  const cell = (align, format, fontId, fillId) => `<xf numFmtId="${format}" fontId="${fontId}" fillId="${fillId}" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
  const body = [['left', 0], ['center', 0], ['center', 164]].flatMap(([align, format]) => [cell(align, format, 0, 0), cell(align, format, 0, 3)]);
  return `${XML}<styleSheet ${SHEET_NS}><numFmts count="1"><numFmt numFmtId="164" formatCode="d/m/yyyy\\ hh:mm"/></numFmts>
<fonts count="4">${font(11, '3B2A1A')}${font(16, '5B3A1C', true)}${font(10, '7A6A55')}${font(11, 'FFFFFF', true)}</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('8A5A2B')}${fill('FDF6E7')}</fills>
<borders count="2"><border/><border>${border}</border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="10"><xf/><xf fontId="1" applyFont="1"/><xf fontId="2" applyFont="1"/>${cell('center', 0, 3, 2)}${body.join('')}</cellXfs></styleSheet>`;
}

function xmlText(value) {
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function columnName(index) {
  return (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);
}

// เวลาเก็บเป็นเวลาไทยอยู่แล้ว จึงใช้ตัวเลขบนหน้าปัดตรง ๆ ไม่แปลงเขตเวลา
function excelTime(value) {
  const [, year, month, ...rest] = value.match(ISO_TIME).map(Number);
  return Date.UTC(year, month - 1, ...rest) / 86400000 + 25569;
}

// ข้อความเขียนเป็นชนิดข้อความเสมอ โปรแกรมตารางจึงไม่รันเป็นสูตร
function textCell(ref, text, style) {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
}

function dataCell(value, column, row) {
  const ref = columnName(column) + row;
  const shade = row % 2;
  if (value === '' || value === null || value === undefined) return `<c r="${ref}" s="${CELL.number + shade}"/>`;
  if (typeof value === 'number') return `<c r="${ref}" s="${CELL.number + shade}"><v>${value}</v></c>`;
  if (ISO_TIME.test(value)) return `<c r="${ref}" s="${CELL.time + shade}"><v>${excelTime(value)}</v></c>`;
  return textCell(ref, value, CELL.text + shade);
}

// ความกว้างตามข้อความที่ยาวสุด สระและวรรณยุกต์ที่อยู่บนล่างไม่กินที่
function columnWidth(header, values) {
  const size = (text) => String(text ?? '').replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
  const longest = values.reduce((most, v) => Math.max(most, ISO_TIME.test(v) ? 16 : size(v)), 9);
  return Math.min(40, Math.max(longest, ...header.split('_').map(size)) + 4);
}

// แถวสูงพอให้สระล่างไม่ขาด ถ้ามีข้อความยาวหลายบรรทัดให้โปรแกรมขยายแถวเอง
function rowHeight(row) {
  return row.some((v) => /\n/.test(v) || String(v ?? '').length > 36) ? '' : ' ht="22" customHeight="1"';
}

function sheetXml({ name, header, rows }, room) {
  const widths = header.map((h, i) => columnWidth(h, rows.map((row) => row[i])));
  const fixed = header.indexOf('กลุ่มตัวอย่าง'); // คอลัมน์ก่อนหน้านี้บอกว่าเป็นใคร ค้างไว้ตอนเลื่อน
  const range = `A${HEADER_ROW}:${columnName(header.length - 1)}${HEADER_ROW + rows.length}`;
  const pages = Math.ceil(widths.reduce((sum, w) => sum + w, 0) / 230); // ตารางกว้างแบ่งหลายหน้า ตัวหนังสือจะได้ไม่เล็กเกินไป
  const lines = [
    `<row r="1" ht="28" customHeight="1">${textCell('A1', name, CELL.title)}</row>`,
    `<row r="2" ht="20" customHeight="1">${textCell('A2', `ห้อง: ${room} · ${rows.length} แถว`, CELL.note)}</row>`,
    `<row r="3" ht="20" customHeight="1">${textCell('A3', 'ช่องว่าง = ยังไม่มีข้อมูล · กลุ่มตัวอย่าง 1 = ใช่ 0 = ไม่ใช่', CELL.note)}</row>`,
    `<row r="${HEADER_ROW}" ht="48" customHeight="1">${header.map((h, i) => textCell(columnName(i) + HEADER_ROW, h.replaceAll('_', '\n'), CELL.header)).join('')}</row>`,
    ...rows.map((row, i) => `<row r="${HEADER_ROW + 1 + i}"${rowHeight(row)}>${row.map((value, column) => dataCell(value, column, HEADER_ROW + 1 + i)).join('')}</row>`),
  ];
  const xml = `${XML}<worksheet ${SHEET_NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="${fixed}" ySplit="${HEADER_ROW}" topLeftCell="${columnName(fixed)}${HEADER_ROW + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="20"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${lines.join('')}</sheetData><autoFilter ref="${range}"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="${pages}" fitToHeight="0"/></worksheet>`;
  return { xml, range, fixed };
}

// หนึ่งตารางต่อหนึ่งแท็บ
function toXlsx(tables, room) {
  const sheets = tables.map((table) => sheetXml(table, room));
  const absolute = (range) => range.replace(/[A-Z]+|\d+/g, (part) => '$' + part);
  const names = sheets.flatMap(({ range, fixed }, i) => [
    `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${tables[i].name}'!${absolute(range)}</definedName>`,
    `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${tables[i].name}'!$A:$${columnName(fixed - 1)},'${tables[i].name}'!$${HEADER_ROW}:$${HEADER_ROW}</definedName>`]);
  const kind = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const relations = (list) => `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL_NS}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  return zipFiles([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${kind}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${kind}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${kind}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', relations([['officeDocument', 'xl/workbook.xml']])],
    ['xl/workbook.xml', `${XML}<workbook ${SHEET_NS} xmlns:r="${REL_NS}"><sheets>${tables.map((t, i) => `<sheet name="${t.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${names.join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', relations([...sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`]), ['styles', 'styles.xml']])],
    ['xl/styles.xml', xlsxStyles()],
    ...sheets.map(({ xml }, i) => [`xl/worksheets/sheet${i + 1}.xml`, xml]),
  ]);
}

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return ~crc;
}

// ไฟล์ .xlsx คือ zip ของไฟล์ XML ที่นี่เก็บแบบไม่บีบอัด
function zipFiles(files) {
  const encoder = new TextEncoder();
  const body = [];
  const index = [];
  let offset = 0;
  let indexSize = 0;
  for (const [name, text] of files) {
    const path = encoder.encode(name);
    const data = encoder.encode(text);
    const info = new DataView(new ArrayBuffer(26)); // ส่วนที่หัวไฟล์และสารบัญใช้เหมือนกัน
    info.setUint16(0, 20, true);
    info.setUint16(8, 0x21, true); // วันที่ 1 ม.ค. 1980 รูปแบบ zip บังคับให้มี
    info.setInt32(10, crc32(data), true);
    info.setUint32(14, data.length, true);
    info.setUint32(18, data.length, true);
    info.setUint16(22, path.length, true);
    const place = new DataView(new ArrayBuffer(14));
    place.setUint32(10, offset, true);
    body.push(new Uint8Array([0x50, 0x4B, 3, 4]), info, path, data);
    index.push(new Uint8Array([0x50, 0x4B, 1, 2, 20, 0]), info, place, path);
    offset += 30 + path.length + data.length;
    indexSize += 46 + path.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...body, ...index, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
