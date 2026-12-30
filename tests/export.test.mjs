// ทดสอบไฟล์ส่งออก การสำรอง และการกู้คืน
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SB3, withVideo } from './room.mjs';

const page = vm.createContext({ Blob, TextEncoder });
for (const file of ['export', 'xlsx', 'students']) vm.runInContext(readFileSync(new URL(`../docs/js/${file}.js`, import.meta.url), 'utf8'), page);
const BACKUP = 'backup-id-for-testing-only';
const plain = (value) => JSON.parse(JSON.stringify(value));
const records = ({ header, rows }) => rows.map((r) => { assert.equal(r.length, header.length); return Object.fromEntries(header.map((h, i) => [h, r[i]])); });
const get = (room, req = {}) => {
  const reply = room.asTeacher('exportData', { classId: 'C1', ...req });
  assert.equal(reply.ok, true, reply.error);
  return Object.fromEntries(plain(reply.data.tables).map((t) => [t.name, records(t)]));
};

// ใส่คะแนนลงชีตโดยตรง เพื่อเทียบกับค่าที่คิดด้วยมือ
function scored() {
  const room = withVideo();
  room.save('T1', { hasVideo: false });
  for (const [i, score] of [10, 12, 0, 15, 14, 9].entries()) {
    room.run(`appendRows('TopicScores', [{ student_id: '1001', topic_id: 'T${i + 1}', score: ${score}, full_score: ${[10, 15, 15, 15, 15, 10][i]}, status: '', help_level: '', note: '', submission_id: '', updated_at: '' }])`);
  }
  room.run(`appendRows('TopicScores', [{ student_id: '1002', topic_id: 'T1', score: '', full_score: 10, status: 'not_submitted', help_level: '', note: '', submission_id: '', updated_at: '' }])`);
  const rubric = (id, topic, d) => room.run(`appendRows('RubricScores', [{ student_id: '${id}', topic_id: '${topic}', d1: ${d[0]}, d2: ${d[1]}, d3: ${d[2]}, d4: ${d[3]}, rubric_version: 1, help_level: 2, note: 'ดี', submission_id: '', updated_at: '' }])`);
  rubric('1001', 'T0', [1, 2, 1, 2]);
  rubric('1001', 'T7', [4, 3, 3, 3]);
  return room;
}

test('สรุปคะแนน: คนละแถว ค่าตรงกับที่คิดด้วยมือ และช่องที่ไม่มีคะแนนว่าง ไม่ใช่ศูนย์', () => {
  const [a, b, ...rest] = get(scored())['สรุปคะแนน'];
  assert.equal(rest.length, 0);
  assert.deepEqual([a['รหัสวิจัย'], a['กลุ่มตัวอย่าง'], a['ก่อนเรียน_ด้าน2'], a['ก่อนเรียน_รวม16'], a['ตอน3_เต็ม15'], a['จำนวนตอนที่มีคะแนน'], a['E1_รวม80'], a['E1_ร้อยละ']], ['S01', 1, 2, 6, 0, 6, 60, 75]);
  assert.deepEqual([a['E2_ด้าน1'], a.E2_รวม16, a['E2_ร้อยละ'], a['คะแนนเก็บ20'], a['คะแนนวิชารวม'], a['เวอร์ชันรูบริก_โครงงาน']], [4, 13, 81.25, 16.25, 76.25, 1]);
  assert.deepEqual([b['ตอน1_เต็ม10'], b['จำนวนตอนที่มีคะแนน'], b['E1_รวม80'], b['E1_ร้อยละ'], b.E2_รวม16, b['คะแนนเก็บ20'], b['คะแนนวิชารวม']], ['', 0, '', '', '', '', '']);
});

test('รายละเอียด: หนึ่งแถวต่อคนต่อเรื่อง มีวิดีโอ งาน คะแนน และสถานะไม่ส่ง', () => {
  const room = withVideo();
  const [kid] = room.kids;
  room.lesson(kid);
  room.step(kid, 'viewSummary', 'T1');
  room.watch(kid, { state: room.state(30, { skipAttempts: 2 }) });
  room.send(kid, room.missionOf('T0'), SB3);
  room.asTeacher('saveScores', { topicId: 'T1', rows: [{ studentId: '1002', score: '', status: 'not_submitted' }] });
  const rows = get(room)['รายละเอียดรายเรื่อง'];
  assert.equal(rows.length, 16);
  const find = (code, sort) => rows.find((r) => r['รหัสวิจัย'] === code && r['ลำดับเรื่อง'] === sort);
  assert.deepEqual([find('S01', 0)['ชิ้นงานที่ส่ง_ฉบับ'], find('S01', 0)['สถานะ'], find('S01', 0)['คะแนนเต็ม']], [2, 'จบแล้ว', 16]);
  assert.deepEqual([find('S01', 1)['ดูวิดีโอ_ครั้ง'], find('S01', 1)['พยายามกรอข้าม_ครั้ง'], find('S01', 1)['ดูจบรอบแรก'], find('S01', 1)['คะแนน']], [1, 2, '', '']);
  assert.match(find('S01', 1)['เริ่มดูวิดีโอ'], /^\d{4}-\d\d-\d\dT.*\+07:00$/);
  assert.deepEqual([find('S02', 1)['สถานะคะแนน'], find('S02', 1)['คะแนน'], find('S02', 2)['สถานะคะแนน']], ['ไม่ส่ง', '', 'ยังไม่มีคะแนน']);
  assert.equal(get(room)['ประวัติการส่งงาน'].length, 3);
});

test('ค่าเริ่มต้นไม่มีชื่อ รหัสประจำตัว อีเมล หรือชื่อไฟล์ และส่งออกได้เฉพาะครู', () => {
  const room = scored();
  room.send(room.kids[0], room.missionOf('T0'), { ...SB3, fileName: 'งานเด็กหญิงจริงใจ.sb3' });
  const text = (req) => JSON.stringify(room.asTeacher('exportData', { classId: '', ...req }).data);
  assert.doesNotMatch(text(), /เด็ก 1|1001|klubpet|จริงใจ|password/);
  assert.match(text({ withNames: true }), /เด็ก 1.*จริงใจ/s);
  assert.doesNotMatch(text({ withNames: true }), /klubpet|password/);
  assert.equal(room.asTeacher('exportData', { classId: 'no-such' }).data.tables[0].rows.length, 0);
  for (const action of ['exportData', 'backupStatus', 'backupNow']) assert.match(room.step(room.kids[0], action).error, /ครูเท่านั้น/);
});

test('เวลาเข้าใช้เป็นข้อมูลดิบ และแบบทดสอบมีทุกครั้งพร้อมบอกครั้งแรก', () => {
  const room = scored();
  room.google('kid1@klubpet.ac.th');
  const attempt = (n, correct) => room.run(`appendRows('TestAttempts', [{ attempt_id: 'a${n}', student_id: '1001', test_id: 'X1', attempt_no: ${n}, started_at: '', submitted_at: '2026-01-0${n}', seconds: '', correct: ${correct}, total: 3 }]); appendRows('Tests', [{ test_id: 'X1', unit_id: 'U1', title: 'ชุดหนึ่ง', published: true }])`);
  attempt(2, 3);
  attempt(1, 1);
  const out = get(room);
  assert.deepEqual(out['แบบทดสอบ'].map((r) => [r['ครั้งที่'], r['ครั้งแรก'], r['ข้อที่ถูก'], r['ร้อยละ'], r['เวลาที่ใช้_วินาที']]), [[1, 1, 1, 33.33, ''], [2, 0, 3, 100, '']]);
  assert.ok(out['การเข้าใช้'].some((r) => r['อุปกรณ์'] === 'tablet' && /T.*\+07:00$/.test(r['เข้าใช้เมื่อ'])));
});

test('CSV: ภาษาไทยเปิดในเอ็กเซลได้ เครื่องหมายพิเศษไม่ทำให้คอลัมน์เลื่อน และไม่รันเป็นสูตร', () => {
  const csv = page.toCsv({ header: ['ก', 'ข'], rows: [['a,"b"\nc', '=1+1'], [0, -5], ['', '-5'], ['@x', '-ลบ']] });
  assert.equal(csv, '\uFEFFก,ข\r\n"a,""b""\nc",\'=1+1\r\n0,-5\r\n,-5\r\n\'@x,\'-ลบ\r\n');
});

test('Excel: หนึ่งตารางต่อแท็บ เวลาเป็นเวลาไทย ข้อความไม่กลายเป็นสูตรหรือโค้ด และช่องว่างไม่เป็น 0', async () => {
  const header = ['รหัสวิจัย', 'ห้อง', 'กลุ่มตัวอย่าง', 'คะแนน_เต็ม10', 'ส่งเมื่อ', 'บันทึก'];
  const rows = [['S01', 'ป.4/1', 1, 0, '2026-01-05T18:00:00+07:00', '=1+1'], ['S02', 'ป.4/1', 0, '', '', '<b>&\u0001']];
  const file = await page.toXlsx([{ name: 'ก', header, rows }, { name: 'ข', header, rows: [] }], 'ป.4/1').text();
  assert.equal(file.match(/<worksheet /g).length, 2);
  assert.match(file, /<c r="A5" s="5" t="inlineStr"><is><t xml:space="preserve">S01</);
  assert.match(file, /<c r="D5" s="7"><v>0<\/v>/);
  assert.match(file, /<c r="D6" s="6"\/>/);
  assert.match(file, /<c r="E5" s="9"><v>46027.75<\/v>/); // 5 ม.ค. 2026 18:00
  assert.match(file, /<c r="F5" s="5" t="inlineStr"><is><t xml:space="preserve">=1\+1</);
  assert.match(file, /&lt;b&gt;&amp;<\/t>/);
  assert.doesNotMatch(file, /<f>|<b>&/);
  assert.equal(page.columnName(27), 'AB');
});

test('สำรอง: สำเนาครบทุกแท็บ ไฟล์งานสำรองครั้งเดียว เกิน 30 วันลงถังขยะ และไม่แตะไฟล์อื่น', () => {
  const room = withVideo();
  const folder = room.folder(BACKUP);
  const add = (name) => { const file = room.folder('seed').createFile({ fileName: name }); folder.items.push(file); return file; };
  const old = Array.from({ length: 31 }, (_, i) => add(`สำรอง 2026-01-${String(i + 1).padStart(2, '0')}T02:00:00+07:00 (อัตโนมัติ) ฐานข้อมูล`));
  const other = add('ไฟล์ของครู');
  room.run('dailyBackup({ triggerUid: "1" })');
  assert.deepEqual(old.map((f) => f.trashed), [true, true, ...Array(29).fill(false)]); // เหลือ 29 วันเก่ากับวันนี้
  assert.equal(other.trashed, false);
  const copy = room.dbs.get('copy1');
  for (const [name, sheet] of room.sheets) assert.deepEqual(copy.tabs.get(name).rows, sheet.rows, name);
  const work = folder.getFoldersByName('ไฟล์งาน').next();
  const count = work.items.length;
  assert.equal(count, room.table('Submissions').length + 1); // ชิ้นงานทุกฉบับกับภาพโจทย์
  assert.ok(room.table('Submissions').every((s) => work.items.some((f) => f.name.startsWith(s.file_id + ' '))));
  room.run('dailyBackup()');
  assert.equal(work.items.length, count);
  const status = room.asTeacher('backupStatus').data;
  assert.deepEqual([status.keepDays, status.count, status.autoAt !== ''], [30, 31, true]);
  const before = folder.items.length;
  assert.equal(room.asTeacher('backupNow').ok, true); // เพิ่งสำรองไป กดซ้ำจึงไม่ทำเพิ่ม
  assert.equal(folder.items.length, before);
});

test('สำเนาไม่ครบต้องแจ้งผิดพลาด ไม่นับเป็นฉบับสำรอง และไม่ลบฉบับเก่า', () => {
  const room = withVideo();
  room.hooks.copyRows = 1;
  assert.throws(() => room.run('dailyBackup()'), /ไม่ครบ/);
  assert.equal(room.asTeacher('backupStatus').data.count, 0);
});

test('กู้คืน: กลับไปใช้ข้อมูล ณ ฉบับสำรอง ระบบบันทึกต่อได้ ชีตเดิมและฉบับสำรองไม่เปลี่ยน', () => {
  const room = withVideo();
  room.run('dailyBackup()');
  const sent = room.table('Submissions').length;
  room.send(room.kids[0], room.missionOf('T0'), SB3);
  room.run('restoreLatestBackup()');
  const id = room.props.get('SHEET_ID');
  assert.notEqual(id, 'sheet');
  assert.equal(room.props.get('SHEET_ID_BEFORE_RESTORE'), 'sheet');
  const rows = (dbId) => room.dbs.get(dbId).tabs.get('Submissions').rows.length - 1;
  assert.deepEqual([rows(id), rows('sheet'), room.dbs.get(id).getName()], [sent, sent + 1, room.dbs.get('sheet').getName()]);
  assert.equal(room.send(room.kids[0], room.missionOf('T0'), SB3).ok, true);
  assert.deepEqual([rows(id), rows('sheet'), rows('copy1')], [sent + 1, sent + 1, sent]);
});

test('ไฟล์รายชื่อของครู: ครบทุกคน รหัสประจำตัวยังเป็นข้อความ ไม่มีรหัสผ่านและรหัสวิจัย', async () => {
  const room = withVideo();
  const { students } = room.asTeacher('roster').data;
  const table = page.rosterTable(students, 'ป.4/1');
  assert.deepEqual(records(plain(table)).map((r) => [r['เลขที่'], r['รหัสประจำตัว'], r['ชื่อผู้ใช้'], r['กลุ่มตัวอย่าง']]), [[1, '1001', 'S1001', 1], [2, '1002', 'S1002', 1]]);
  const file = await page.toXlsx([table], 'ป.4/1').text();
  for (const s of room.table('Students')) for (const secret of ['secret-', s.password_hash, s.password_salt, `>${s.research_code}<`]) assert.ok(!file.includes(secret));
});
