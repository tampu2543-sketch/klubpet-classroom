// สำรองชีตทุกวันด้วยทริกเกอร์ที่ครูตั้ง และสำรองไฟล์งานเฉพาะไฟล์ที่ยังไม่มีสำเนา

const BACKUP_NAME = /^สำรอง (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)\S* \((อัตโนมัติ|กดเอง)\) (.+)$/;
const DEFAULT_KEEP_DAYS = 30;

// ชื่อนี้ใช้ในทริกเกอร์ ห้ามเปลี่ยน
function dailyBackup(e) {
  backup(e && e.triggerUid ? 'อัตโนมัติ' : 'กดเอง', 240);
}

// ปุ่มบนหน้าเว็บ ถ้าหน้าเว็บส่งซ้ำเพราะเน็ตสะดุด ไม่ทำสำเนาเพิ่ม
function backupNow() {
  const [latest] = backupList();
  if (!latest || Date.now() - Date.parse(latest.at + '+07:00') > 120000) backup('กดเอง', 20);
  return backupStatus();
}

function backupStatus() {
  const list = backupList();
  const auto = list.find((b) => b.kind === 'อัตโนมัติ');
  return { keepDays: keepDays(), count: list.length, latestAt: list.length ? list[0].at + '+07:00' : '', autoAt: auto ? auto.at + '+07:00' : '' };
}

function backup(kind, fileSeconds) {
  const db = openDb();
  const rowCounts = (book) => Object.keys(TABLES).map((name) => book.getSheetByName(name).getLastRow());
  const before = rowCounts(db);
  const copy = DriveApp.getFileById(db.getId()).makeCopy('สำรอง ' + isoAt(Date.now()) + ' (' + kind + ') ' + db.getName(), backupFolder());
  const after = rowCounts(SpreadsheetApp.openById(copy.getId()));
  if (after.some((count, i) => count < before[i])) {
    copy.setName('ไม่ครบ ' + copy.getName());
    throw new Error('สำเนาชีตไม่ครบทุกแถว');
  }
  const list = backupList();
  const days = [...new Set(list.map((b) => b.at.slice(0, 10)))].slice(0, keepDays());
  list.filter((b) => !days.includes(b.at.slice(0, 10))).forEach((b) => b.file.setTrashed(true));
  copyNewFiles(fileSeconds);
}

// ใหม่สุดก่อน นับเฉพาะไฟล์ที่ระบบตั้งชื่อเอง ไฟล์อื่นที่ครูวางไว้ในโฟลเดอร์จึงไม่ถูกลบ
function backupList() {
  return listFiles(backupFolder()).map((file) => ({ file, parts: file.getName().match(BACKUP_NAME) })).filter((b) => b.parts)
    .map(({ file, parts: [, at, kind, dbName] }) => ({ file, at, kind, dbName })).sort((a, b) => (a.at < b.at ? 1 : -1));
}

function keepDays() {
  const days = Number(getSetting('backup_keep_days'));
  return Number.isInteger(days) && days > 0 ? days : DEFAULT_KEEP_DAYS;
}

function backupFolder() {
  const id = getSetting('backup_folder').match(/[\w-]{25,}/);
  if (!id) throw userError('ยังไม่ได้ตั้งโฟลเดอร์สำรองในแท็บ Settings');
  return DriveApp.getFolderById(id[0]);
}

function listFiles(folder) {
  const list = [];
  for (const files = folder.getFiles(); files.hasNext();) list.push(files.next());
  return list;
}

// ไฟล์งานไม่ถูกเขียนทับ จึงสำรองครั้งเดียวต่อไฟล์ ชื่อสำเนาขึ้นต้นด้วยรหัสไฟล์เดิมในชีต ถ้าหมดเวลา รอบหน้าทำต่อ
function copyNewFiles(seconds) {
  const until = Date.now() + seconds * 1000;
  const target = childFolder(backupFolder(), 'ไฟล์งาน');
  const copied = new Set(listFiles(target).map((f) => f.getName().split(' ')[0]));
  const folders = [filesFolder()];
  for (const inside = folders[0].getFolders(); inside.hasNext();) folders.push(inside.next());
  for (const file of folders.flatMap(listFiles).filter((f) => !copied.has(f.getId()))) {
    if (Date.now() > until) return;
    file.makeCopy(file.getId() + ' ' + file.getName(), target);
  }
}

function childFolder(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

// กู้คืน: ครูกดรันในหน้า Apps Script เท่านั้น ใช้สำเนาของฉบับล่าสุดเป็นฐานข้อมูลใหม่ ชีตเดิมและฉบับสำรองไม่ถูกแก้
function restoreLatestBackup() {
  const props = PropertiesService.getScriptProperties();
  const [latest] = backupList();
  if (!latest) throw new Error('ยังไม่มีฉบับสำรอง');
  const restored = latest.file.makeCopy(latest.dbName, DriveApp.getRootFolder());
  locked(() => {
    props.setProperty('SHEET_ID_BEFORE_RESTORE', props.getProperty('SHEET_ID'));
    props.setProperty('SHEET_ID', restored.getId());
    CacheService.getScriptCache().removeAll(['settings', ...Object.keys(TABLES).map((name) => 'table_' + name)]);
    clearAttemptCounts();
  });
  console.log('กู้คืนจากฉบับ ' + latest.at + ' แล้ว ชีตที่ใช้ตอนนี้: ' + openDb().getUrl());
}
