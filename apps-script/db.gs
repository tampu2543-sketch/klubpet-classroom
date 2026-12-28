// อ่านและเขียนชีตฐานข้อมูล

function openDb() {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
}

function getSetting(key) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('settings');
  const settings = cached
    ? JSON.parse(cached)
    : Object.fromEntries(openDb().getSheetByName('Settings').getDataRange().getValues().slice(1));
  if (!cached) cache.put('settings', JSON.stringify(settings), 60);
  return String(settings[key] || '').trim();
}

// อ่านชีตครั้งหนึ่งราว 0.3 วินาทีไม่ว่ากี่แท็บ จึงอ่านทุกแท็บหลักพร้อมกันแล้วใช้ตลอดคำขอนี้ แท็บประวัติยาวขึ้นเรื่อย ๆ จึงอ่านแยก
const LOG_TABLES = ['ContentLog', 'VideoEvents', 'AccessLog', 'ScoreLog'];
let loaded = {};
let cachedText = {};
let batchFailed = false;

// ต้องเรียกเมื่อเริ่มคำขอและเมื่อได้ล็อก เพราะคนอื่นอาจเพิ่งเขียน
function forgetTables() {
  loaded = {};
  cachedText = {};
}

function loadTables(names) {
  SpreadsheetApp.flush(); // Sheets API ไม่เห็นค่าที่เพิ่งเขียนและยังไม่ลงชีต
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  const { valueRanges } = Sheets.Spreadsheets.Values.batchGet(id, { ranges: names, valueRenderOption: 'UNFORMATTED_VALUE' });
  names.forEach((name, i) => { loaded[name] = valueRanges[i].values; });
}

// คืนทุกแถวเป็นอ็อบเจกต์ตามชื่อคอลัมน์
function readTable(name) {
  if (!loaded[name] && !batchFailed) {
    try {
      loadTables(LOG_TABLES.includes(name) ? [name] : Object.keys(TABLES).filter((n) => !LOG_TABLES.includes(n)));
    } catch (err) {
      batchFailed = true; // กูเกิลให้อ่านแบบนี้ราว 60 ครั้งต่อนาที ทั้งห้องใช้พร้อมกันอาจเกิน จึงอ่านทีละแท็บแทน
      console.log('อ่านทีละแท็บ: ' + err.message);
    }
  }
  loaded[name] = loaded[name] || openDb().getSheetByName(name).getDataRange().getValues();
  const [header, ...rows] = loaded[name];
  return rows.map((row) => Object.fromEntries(header.map((column, i) => [column, row[i] === undefined ? '' : row[i]]))); // ช่องว่างท้ายแถวไม่ถูกส่งมา
}

// อ่านแถวเดียวจากชีตโดยตรง ใช้ในล็อกที่ต้องสั้น
function readRow(name, row) {
  const [values] = openDb().getSheetByName(name).getRange(row, 1, 1, TABLES[name].length).getValues();
  return Object.fromEntries(TABLES[name].map((column, i) => [column, values[i]]));
}

// เนื้อหาที่ทั้งห้องอ่านซ้ำ จำไว้ 1 นาที ล้างทันทีเมื่อครูบันทึก และถามแคชแท็บละครั้งต่อคำขอ
function readCached(name) {
  const cache = CacheService.getScriptCache();
  cachedText[name] = cachedText[name] || cache.get('table_' + name);
  if (cachedText[name]) return JSON.parse(cachedText[name]);
  const rows = readTable(name);
  try {
    cache.put('table_' + name, JSON.stringify(rows), 60);
  } catch (err) {
    console.log('ตาราง ' + name + ' ใหญ่เกินแคช 100 KB จึงอ่านจากชีตทุกครั้ง');
  }
  return rows;
}

function clearCached(...names) {
  SpreadsheetApp.flush();
  forgetTables();
  names.forEach((name) => CacheService.getScriptCache().remove('table_' + name));
}

// เขียนแถวต่อเนื่องกัน เริ่มที่แถว firstRow ของชีต ต้องเรียกภายใน once หรือ locked
function writeRows(name, firstRow, rows) {
  const values = rows.map((row) => TABLES[name].map((column) => row[column]));
  const sheet = openDb().getSheetByName(name);
  const maxRows = sheet.getMaxRows();
  if (firstRow + rows.length - 1 > maxRows) sheet.insertRowsAfter(maxRows, rows.length + 1000); // แถวใหม่ได้รูปแบบข้อความตามแถวก่อนหน้า
  sheet.getRange(firstRow, 1, values.length, TABLES[name].length).setValues(values);
  delete loaded[name];
}

// เขียนทุกแถวกลับ ใช้กับตารางที่แก้หรือเพิ่มแถว ไม่ใช่ลบ
function writeTable(name, rows) {
  writeRows(name, 2, rows);
}

// คืนเลขแถวแรกที่เขียน
function appendRows(name, rows) {
  const firstRow = openDb().getSheetByName(name).getLastRow() + 1;
  writeRows(name, firstRow, rows);
  return firstRow;
}

function hasId(name, id) {
  if (!LOG_TABLES.includes(name)) return readTable(name).some((row) => row[TABLES[name][0]] === id);
  return !!openDb().getSheetByName(name).getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
}

function isoAt(ms) {
  return Utilities.formatDate(new Date(ms), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

// กันสองคำขอเขียนชีตพร้อมกัน ให้ทำงานข้างในสั้นที่สุด
function locked(write) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    forgetTables();
    const result = write();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

// หน้าเว็บรุ่นเก่าที่ค้างในเครื่องไม่ส่งรหัสมา ถ้าปล่อยผ่าน คำขอของหลายคนจะถูกนับเป็นคำขอเดียวกัน
function checkRequestId(id) {
  if (typeof id !== 'string' || !/^[\w-]{8,80}$/.test(id)) throw userError('หน้าเว็บนี้เป็นรุ่นเก่า ปิดแล้วเปิดใหม่อีกครั้ง');
}

// เขียนทีละคำขอ ถ้าหน้าเว็บส่งคำขอเดิมซ้ำ จะคืนผลเดิมโดยไม่เขียนซ้ำ
function once(requestId, write) {
  checkRequestId(requestId);
  const cache = CacheService.getScriptCache();
  return locked(() => {
    const done = cache.get('done_' + requestId);
    if (done) return JSON.parse(done);
    const result = write();
    SpreadsheetApp.flush(); // เขียนชีตสำเร็จก่อน จึงจำว่าทำแล้ว
    cache.put('done_' + requestId, JSON.stringify(result), 600);
    return result;
  });
}
