// ทดสอบล็อกอิน สิทธิ์ และรายชื่อนักเรียน
import assert from 'node:assert/strict';
import test from 'node:test';
import { CLIENT_ID, system, TEACHER } from './fake-google.mjs';

const claimsFor = (email, extra = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  exp: String(Math.floor(Date.now() / 1000) + 600),
  email,
  email_verified: 'true',
  hd: 'klubpet.ac.th',
  ...extra,
});

let requests = 0;
const kid = (n, extra = {}) => ({ studentId: `100${n}`, name: `เด็ก ${n}`, nickname: '', email: `kid${n}@klubpet.ac.th`, className: 'ป.4/1', password: `secret-${n}`, ...extra });

function classroom() {
  const sys = system();
  sys.run('createTables(openDb())');
  const google = (email, extra) => {
    sys.google.claims = claimsFor(email, extra);
    return sys.call({ action: 'loginGoogle', idToken: 'x', requestId: `request-${++requests}`, device: 'tablet' });
  };
  const password = (email, pass) => sys.call({ action: 'loginPassword', email, password: pass, requestId: `request-${++requests}` });
  const teacher = google(TEACHER).data.token;
  const asTeacher = (action, data = {}) => sys.call({ action, token: teacher, requestId: `request-${++requests}`, ...data });
  return { ...sys, google, password, asTeacher };
}

function withKids(rows = [kid(1), kid(2)]) {
  const room = classroom();
  assert.equal(room.asTeacher('createClass', { name: 'ป.4/1', subject: 'วิทยาการคำนวณ' }).ok, true);
  const reply = room.asTeacher('importStudents', { rows, inSample: true });
  assert.equal(reply.ok, true, reply.error);
  return room;
}

test('แยกครู นักเรียน และคนที่ไม่มีในรายชื่อ จากอีเมลในโทเค็น', () => {
  const { google } = withKids();
  assert.equal(google('Teacher@klubpet.ac.th').data.user.role, 'teacher');
  assert.deepEqual(google('kid1@klubpet.ac.th').data.user, { role: 'student', studentId: '1001', name: 'เด็ก 1', nickname: '', classes: ['ป.4/1'] });
  assert.match(google('stranger@klubpet.ac.th').error, /ติดต่อครู/);
});

test('ปฏิเสธโทเค็นกูเกิลที่ไม่ถูกต้อง และให้ส่งซ้ำเมื่อกูเกิลขัดข้อง', () => {
  const room = classroom();
  const bad = [{ aud: 'other' }, { iss: 'evil.com' }, { exp: '1' }, { email_verified: 'false' }, { hd: 'gmail.com' }, { hd: undefined }];
  for (const extra of bad) assert.equal(room.google(TEACHER, extra).ok, false, JSON.stringify(extra));
  const down = system({ status: 503 });
  assert.equal(down.call({ action: 'loginGoogle', idToken: 'x' }).retry, true);
  const refused = system({ status: 400 });
  assert.equal(refused.call({ action: 'loginGoogle', idToken: 'x' }).ok, false);
});

test('รหัสผ่านสำรอง: ถูกเข้าได้ ผิดเข้าไม่ได้ และชีตไม่มีรหัสจริง', () => {
  const { password, table } = withKids();
  assert.equal(password(' KID1@klubpet.ac.th ', 'secret-1').data.user.name, 'เด็ก 1');
  assert.equal(password('kid1@klubpet.ac.th', 'secret-2').ok, false);
  assert.equal(password('kid1@klubpet.ac.th', '').ok, false);
  assert.equal(password('nobody@klubpet.ac.th', 'secret-1').error, password('kid2@klubpet.ac.th', 'x').error);
  assert.equal(password(TEACHER, 'secret-1').ok, false);
  assert.ok(!JSON.stringify(table('Students')).includes('secret-'));
});

test('ใส่รหัสผิด 5 ครั้งถูกพัก และครูรีเซ็ตแล้วเข้าได้', () => {
  const { password, asTeacher } = withKids();
  for (let i = 0; i < 5; i++) password('kid1@klubpet.ac.th', 'wrong');
  assert.match(password('kid1@klubpet.ac.th', 'secret-1').error, /รอ 10 นาที/);
  assert.equal(password('kid2@klubpet.ac.th', 'secret-2').ok, true);
  assert.equal(asTeacher('resetPassword', { studentId: '1001', password: 'new-secret' }).ok, true);
  assert.equal(password('kid1@klubpet.ac.th', 'secret-1').ok, false);
  assert.equal(password('kid1@klubpet.ac.th', 'new-secret').ok, true);
});

test('รีเซ็ตรหัสหรือออกจากระบบแล้ว เซสชันเดิมใช้ไม่ได้', () => {
  const { call, password, asTeacher } = withKids();
  const kid1 = password('kid1@klubpet.ac.th', 'secret-1').data.token;
  const kid2 = password('kid2@klubpet.ac.th', 'secret-2').data.token;
  asTeacher('resetPassword', { studentId: '1001', password: 'new-secret' });
  assert.equal(call({ action: 'whoami', token: kid1 }).expired, true);
  assert.equal(call({ action: 'whoami', token: kid2 }).ok, true);
  call({ action: 'logout', token: kid2 });
  assert.equal(call({ action: 'whoami', token: kid2 }).expired, true);
});

test('ไม่มีเซสชันหรือเป็นนักเรียน เรียกคำสั่งครูไม่ได้ และข้อมูลไม่เปลี่ยน', () => {
  const { call, password, table } = withKids();
  const token = password('kid1@klubpet.ac.th', 'secret-1').data.token;
  const before = JSON.stringify([table('Students'), table('Classes')]);
  for (const action of ['roster', 'createClass', 'importStudents', 'resetPassword']) {
    const req = { action, requestId: 'request-kid', role: 'teacher', email: TEACHER, name: 'x', subject: 'y', studentId: '1002', password: 'hacked-1', rows: [kid(9)] };
    assert.match(call({ ...req, token }).error, /ครูเท่านั้น/);
    assert.equal(call({ ...req, token: 'fake' }).expired, true);
  }
  assert.equal(JSON.stringify([table('Students'), table('Classes')]), before);
});

test('คำสั่งแปลกปลอมถูกปฏิเสธ', () => {
  const { asTeacher } = classroom();
  for (const action of ['constructor', '__proto__', 'nope']) assert.equal(asTeacher(action).ok, false);
});

test('รายชื่อที่ส่งให้หน้าครูไม่มีแฮชรหัสผ่าน', () => {
  const { asTeacher, table } = withKids();
  const reply = JSON.stringify(asTeacher('roster'));
  for (const s of table('Students')) assert.ok(!reply.includes(s.password_hash) && !reply.includes(s.password_salt));
});

test('ส่งคำขอนำเข้าเดิมซ้ำ ได้ผลเดิมและไม่มีแถวซ้ำ', () => {
  const { asTeacher, table } = withKids();
  const req = { requestId: 'request-same', rows: [kid(3)], inSample: false };
  assert.deepEqual(asTeacher('importStudents', req).data, { added: ['1003'], updated: 0 });
  assert.deepEqual(asTeacher('importStudents', req).data, { added: ['1003'], updated: 0 });
  assert.equal(table('Students').length, 3);
  assert.equal(table('Students')[2].in_sample, false);
});

test('นำเข้าคนเดิม: แก้ชื่อได้ แต่รหัสวิจัย รหัสผ่าน และกลุ่มตัวอย่างไม่เปลี่ยน', () => {
  const { asTeacher, table, password } = withKids([kid(2), kid(1)]);
  assert.deepEqual(table('Students').map((s) => [s.student_id, s.research_code]), [['1001', 'S01'], ['1002', 'S02']]);
  const reply = asTeacher('importStudents', { rows: [kid(1, { name: 'ชื่อใหม่', password: 'other-pass' }), kid(0)], inSample: false });
  assert.deepEqual(reply.data, { added: ['1000'], updated: 1 });
  assert.deepEqual(table('Students').map((s) => [s.student_id, s.research_code, s.name, s.in_sample]),
    [['1001', 'S01', 'ชื่อใหม่', true], ['1002', 'S02', 'เด็ก 2', true], ['1000', 'S03', 'เด็ก 0', false]]);
  assert.equal(password('kid1@klubpet.ac.th', 'secret-1').ok, true);
  assert.equal(table('Enrollments').length, 3);
});

test('มีแถวผิดแม้แถวเดียว ไม่บันทึกเลยและบอกว่าแถวไหน', () => {
  const { asTeacher, table } = withKids();
  const bad = [
    [{ email: 'a@gmail.com' }, /@klubpet/], [{ email: 'kid1@klubpet.ac.th' }, /คนอื่นใช้แล้ว/], [{ email: TEACHER }, /คนอื่นใช้แล้ว/],
    [{ className: 'ป.9/9' }, /ไม่พบห้อง/], [{ name: '' }, /ยังไม่ได้ใส่ชื่อ/], [{ name: '=1+1' }, /เครื่องหมาย/], [{ studentId: 'ก1' }, /รหัสประจำตัว/],
    [{ studentId: '1004' }, /ซ้ำ/], [{ password: '123' }, /รหัสผ่าน/],
  ];
  for (const [extra, message] of bad) {
    assert.match(asTeacher('importStudents', { rows: [kid(4), kid(5, extra)] }).error, message);
    assert.equal(table('Students').length, 2);
    assert.equal(table('Enrollments').length, 2);
  }
  assert.match(asTeacher('importStudents', { rows: [kid(4), kid(5, { name: '' })] }).error, /คนที่ 2/);
});

test('สร้างห้องชื่อและวิชาซ้ำไม่ได้', () => {
  const { asTeacher, table } = withKids();
  assert.equal(asTeacher('createClass', { name: 'ป.4/1', subject: 'วิทยาการคำนวณ' }).ok, false);
  assert.equal(asTeacher('createClass', { name: 'ป.4/2', subject: 'วิทยาการคำนวณ' }).data.classId, 'C2');
  assert.equal(table('Classes').length, 2);
});

function withVideo() {
  const room = withKids();
  const saved = room.asTeacher('saveVideo', { topicId: 'T1', youtubeId: 'abcdefghijk', durationSec: 100.6 });
  assert.equal(saved.ok, true, saved.error);
  const kids = [1, 2].map((n) => room.password(`kid${n}@klubpet.ac.th`, `secret-${n}`).data.token);
  const lesson = (token) => room.call({ action: 'lesson', topicId: 'T1', token }).data;
  const videoId = lesson(kids[0]).videos[0].videoId;
  const state = (maxSec, extra = {}) => ({ lastSec: maxSec, maxSec, views: 1, watchedSec: maxSec, skipAttempts: 0, done: false, ...extra });
  const watch = (token, req) => room.call({ action: 'watch', token, videoId, batchId: `batch-${++requests}xx`, state: state(0), events: [], ...req });
  // ย้อนเวลาที่บันทึกล่าสุด เหมือนเวลาผ่านไปแล้ว
  const passed = (sec) => {
    for (const row of room.sheets.get('VideoProgress').rows.slice(1)) row[9] = new Date(Date.now() - sec * 1000 + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00';
  };
  return { ...room, kids, lesson, videoId, state, watch, passed };
}

test('บันทึกการดูแยกรายคน และเปิดใหม่ได้จุดเดิม', () => {
  const { kids, lesson, watch, state, table } = withVideo();
  const events = [{ type: 'play', from: 0, to: 0, round: 1, agoMs: 5000 }, { type: 'evil', from: 0, to: 0, round: 1, agoMs: 0 }];
  assert.equal(watch(kids[0], { state: state(20), events }).ok, true);
  assert.equal(lesson(kids[0]).videos[0].progress.lastSec, 20);
  assert.equal(lesson(kids[1]).videos[0].progress.lastSec, 0);
  assert.equal(table('VideoProgress').length, 1);
  assert.deepEqual(table('VideoEvents').map((e) => [e.student_id, e.type, e.round]), [['1001', 'play', 1]]);
});

test('ส่งชุดเดิมซ้ำ ยอดและเหตุการณ์ไม่เพิ่ม และยอดลดลงไม่ได้', () => {
  const { kids, watch, state, table } = withVideo();
  const req = { batchId: 'batch-same', state: state(20, { skipAttempts: 2 }), events: [{ type: 'skip', from: 3, to: 50, round: 1, agoMs: 0 }] };
  watch(kids[0], req);
  watch(kids[0], req);
  watch(kids[0], { state: state(5) });
  assert.equal(table('VideoEvents').length, 1);
  const [row] = table('VideoProgress');
  assert.deepEqual([row.max_sec, row.watched_sec, row.skip_attempts, row.last_sec], [20, 20, 2, 5]);
});

test('อ้างว่าดูจบเร็วกว่าเวลาจริงไม่ได้ แต่ดูครบเวลาแล้วจบได้', () => {
  const { kids, watch, state, passed, table } = withVideo();
  const all = { state: state(100, { done: true }) };
  assert.deepEqual([watch(kids[0], all).data.progress.done, table('VideoProgress')[0].max_sec], [false, 30]);
  passed(60);
  assert.equal(watch(kids[0], all).data.progress.done, true);
  const doneAt = table('VideoProgress')[0].done_at;
  assert.match(doneAt, /^\d{4}-.*\+07:00$/);
  watch(kids[0], { state: state(1) });
  assert.equal(table('VideoProgress')[0].done_at, doneAt);
});

test('ค่าผิดปกติไม่ทำให้ข้อมูลเสีย และครูไม่มีแถวการดู', () => {
  const { kids, watch, asTeacher, table, videoId } = withVideo();
  watch(kids[0], { state: { maxSec: 'x', lastSec: -5, views: null, watchedSec: Infinity, skipAttempts: {} }, events: 'x' });
  const [row] = table('VideoProgress');
  assert.deepEqual([row.max_sec, row.last_sec, row.views, row.watched_sec, row.skip_attempts, row.done_at], [0, 0, 0, 0, 0, '']);
  assert.equal(asTeacher('watch', { videoId, batchId: 'batch-teacher' }).ok, false);
  assert.equal(watch(kids[0], { videoId: 'V999' }).ok, false);
});

test('เปลี่ยนคลิปแล้วเริ่มนับใหม่ ประวัติเดิมยังอยู่ และนักเรียนเปลี่ยนคลิปเองไม่ได้', () => {
  const { kids, watch, state, asTeacher, call, lesson, table, videoId } = withVideo();
  watch(kids[0], { state: state(20) });
  assert.match(call({ action: 'saveVideo', token: kids[0], requestId: 'request-kid', topicId: 'T1', youtubeId: 'hackhackhac', durationSec: 9 }).error, /ครูเท่านั้น/);
  asTeacher('saveVideo', { topicId: 'T1', youtubeId: 'zzzzzzzzzzz', durationSec: 50 });
  const { videos } = lesson(kids[0]);
  assert.equal(videos.length, 1);
  assert.notEqual(videos[0].videoId, videoId);
  assert.equal(videos[0].progress.maxSec, 0);
  assert.equal(watch(kids[0], {}).ok, false);
  assert.equal(table('VideoProgress')[0].max_sec, 20);
});

test('เรื่องที่ยังไม่เผยแพร่ นักเรียนไม่เห็นคลิป', () => {
  const { kids, lesson, sheets, call } = withVideo();
  sheets.get('Topics').rows[2][10] = false;
  assert.deepEqual(lesson(kids[0]), { title: '', videos: [] });
  assert.deepEqual(call({ action: 'lesson', topicId: 'T2', token: kids[0] }).data, { title: '', videos: [] });
});

test('บันทึกการเข้าใช้ทุกครั้งที่นักเรียนล็อกอิน ส่งซ้ำไม่นับเพิ่ม และไม่บันทึกครู', () => {
  const { google, call, table, asTeacher } = withKids();
  google('kid1@klubpet.ac.th');
  const again = { action: 'loginPassword', email: 'kid1@klubpet.ac.th', password: 'secret-1', requestId: 'login-same', device: 'hack' };
  assert.equal(call(again).ok, true);
  assert.equal(call(again).ok, true);
  call({ ...again, password: 'wrong', requestId: 'login-wrong' });
  assert.deepEqual(table('AccessLog').map((a) => [a.student_id, a.device]), [['1001', 'tablet'], ['1001', '']]);
  assert.match(table('AccessLog')[0].at, /\+07:00$/);
  assert.equal(asTeacher('usage', { classId: 'C1' }).data.accesses.length, 2);
  assert.equal(asTeacher('usage', { classId: 'C9' }).data.accesses.length, 0);
});

test('สรุปการดูให้ครูเท่านั้น', () => {
  const { kids, watch, state, asTeacher, call } = withVideo();
  watch(kids[0], { state: state(20) });
  const { videos } = asTeacher('usage', { classId: 'C1' }).data;
  assert.deepEqual(videos.map((v) => [v.studentId, v.watchedSec, v.views]), [['1001', 20, 1]]);
  assert.match(call({ action: 'usage', classId: 'C1', token: kids[0] }).error, /ครูเท่านั้น/);
});

test('บันทึกเกิน 1,000 แถวได้', () => {
  const { sheets, google, table } = withKids();
  const { rows } = sheets.get('AccessLog');
  while (rows.length < 1000) rows.push(['x', '1001', '', '']);
  assert.equal(google('kid1@klubpet.ac.th').ok, true);
  assert.equal(table('AccessLog').length, 1000);
});

test('คำขอจากหน้าเว็บรุ่นเก่าที่ไม่มีรหัสคำขอ ถูกปฏิเสธและไม่บันทึก', () => {
  const { kids, call, table, videoId } = withVideo();
  const before = table('AccessLog').length;
  assert.match(call({ action: 'loginPassword', email: 'kid1@klubpet.ac.th', password: 'secret-1' }).error, /รุ่นเก่า/);
  assert.match(call({ action: 'watch', token: kids[0], videoId, state: {}, events: [] }).error, /รุ่นเก่า/);
  assert.equal(table('AccessLog').length, before);
  assert.equal(table('VideoProgress').length, 0);
});
