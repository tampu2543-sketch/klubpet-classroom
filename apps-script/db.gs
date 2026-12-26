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

// คืนทุกแถวเป็นอ็อบเจกต์ตามชื่อคอลัมน์
function readTable(name) {
  const [header, ...rows] = openDb().getSheetByName(name).getDataRange().getValues();
  return rows.map((row) => Object.fromEntries(header.map((column, i) => [column, row[i]])));
}

// เขียนทุกแถวกลับ ใช้กับตารางที่แก้หรือเพิ่มแถว ไม่ใช่ลบ และต้องเรียกภายใน once
function writeTable(name, rows) {
  const values = rows.map((row) => TABLES[name].map((column) => row[column]));
  openDb().getSheetByName(name).getRange(2, 1, values.length, TABLES[name].length).setValues(values);
}

// เขียนทีละคำขอ ถ้าหน้าเว็บส่งคำขอเดิมซ้ำ จะคืนผลเดิมโดยไม่เขียนซ้ำ
function once(requestId, write) {
  if (!/^[\w-]{8,80}$/.test(requestId)) throw userError('รหัสคำขอไม่ถูกต้อง');
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const done = cache.get('done_' + requestId);
    if (done) return JSON.parse(done);
    const result = write();
    SpreadsheetApp.flush();
    cache.put('done_' + requestId, JSON.stringify(result), 600);
    return result;
  } finally {
    lock.releaseLock();
  }
}
