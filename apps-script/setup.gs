// ครูกดรัน setup เพื่ออนุญาตสิทธิ์ สร้างชีตฐานข้อมูล และเพิ่มแท็บที่ยังไม่มี รันซ้ำได้

function setup() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('SHEET_ID')) {
    createTables(openDb());
    console.log('โครงสร้างชีตครบแล้ว: ' + openDb().getUrl());
    return;
  }
  const name = DriveApp.getFileById(ScriptApp.getScriptId()).getName();
  const db = SpreadsheetApp.create(name + ' - ฐานข้อมูล');
  db.setSpreadsheetTimeZone('Asia/Bangkok');

  db.getSheets()[0].setName('Settings').getRange(1, 1, 4, 2).setValues([
    ['key', 'value'],
    ['teacher_email', Session.getEffectiveUser().getEmail()],
    ['files_folder', ''],
    ['backup_folder', ''],
  ]);
  db.insertSheet('LoadTest').appendRow(['request_id', 'created_at']);

  createTables(db);
  props.setProperty('SHEET_ID', db.getId());
  console.log('สร้างชีตแล้ว: ' + db.getUrl());
}

// ตรวจว่าเปิดโฟลเดอร์ที่ครูวางลิงก์ไว้ในชีต Settings ได้ และไม่ได้แชร์สาธารณะ
function checkFolders() {
  return ['files_folder', 'backup_folder'].map((key) => {
    const id = (getSetting(key).match(/[\w-]{25,}/) || [])[0];
    if (!id) return { key, status: 'missing' };
    try {
      const access = DriveApp.getFolderById(id).getSharingAccess();
      return { key, status: access === DriveApp.Access.PRIVATE ? 'ok' : 'shared' };
    } catch (err) {
      return { key, status: 'error' };
    }
  });
}
