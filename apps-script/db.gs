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

// เพิ่มแถวเพียงครั้งเดียวต่อรหัสคำขอ แม้หน้าเว็บจะส่งซ้ำ
function appendOnce(sheetName, requestId, values) {
  if (!/^[\w-]{8,80}$/.test(requestId)) throw userError('รหัสคำขอไม่ถูกต้อง');
  const sheet = openDb().getSheetByName(sheetName); // เปิดก่อนล็อก คนอื่นจะได้รอสั้นลง
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const found = sheet.getRange('A:A').createTextFinder(requestId).matchEntireCell(true).findNext();
    if (!found) sheet.appendRow([requestId, ...values]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function countRows(sheetName, idPrefix) {
  const ids = openDb().getSheetByName(sheetName).getRange('A:A').getValues();
  return ids.filter(([id]) => String(id).startsWith(idPrefix + '-')).length;
}

function isoNow() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', "yyyy-MM-dd'T'HH:mm:ssXXX");
}
