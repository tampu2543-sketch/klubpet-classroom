// ทดสอบปุ่มแก้ไข ซ่อน และนำออก และการอ่านชีตครั้งเดียวต่อคำขอ
import assert from 'node:assert/strict';
import test from 'node:test';
import { kid, SB3, withKids, withVideo } from './room.mjs';

test('แก้ชื่อห้อง ซ่อน และแสดงอีกครั้ง ข้อมูลในห้องไม่เปลี่ยน', () => {
  const { asTeacher, password, table } = withKids();
  const save = (data) => asTeacher('saveClass', { classId: 'C1', name: 'ป.4/1', subject: 'วิทยาการคำนวณ', active: true, ...data });
  assert.equal(save({ name: 'ป.4/9' }).data.roster.classes[0].name, 'ป.4/9');
  const before = JSON.stringify([table('Students'), table('Enrollments')]);
  const { roster } = save({ active: false }).data;
  assert.deepEqual([roster.classes.length, roster.hiddenClasses[0].name], [0, 'ป.4/1']);
  assert.deepEqual(password('kid1@klubpet.ac.th', 'secret-1').data.user.classes, []);
  assert.match(asTeacher('createClass', { name: 'ป.4/1', subject: 'วิทยาการคำนวณ' }).error, /ซ่อนอยู่/);
  assert.equal(save().data.roster.classes.length, 1);
  assert.equal(JSON.stringify([table('Students'), table('Enrollments')]), before);
  asTeacher('createClass', { name: 'ป.4/2', subject: 'วิทยาการคำนวณ' });
  assert.match(save({ name: 'ป.4/2' }).error, /ชื่อนี้แล้ว/);
  for (const bad of [{ classId: 'C9' }, { name: '' }, { active: 'x' }]) assert.equal(save(bad).ok, false);
});

test('แก้ข้อมูลนักเรียน: รหัสวิจัยและรหัสผ่านไม่เปลี่ยน อีเมลซ้ำไม่ได้ และเก็บประวัติกลุ่มตัวอย่าง', () => {
  const { asTeacher, google, password, table } = withKids();
  const [old] = table('Students');
  const save = (data) => asTeacher('saveStudent', { studentId: '1001', name: 'ชื่อใหม่', nickname: '', email: 'new@klubpet.ac.th', inSample: false, ...data });
  assert.equal(save().ok, true);
  const [now, other] = table('Students');
  assert.deepEqual(now, { ...old, name: 'ชื่อใหม่', email: 'new@klubpet.ac.th', in_sample: false });
  assert.equal(other.name, 'เด็ก 2');
  assert.deepEqual(table('ContentLog').map((l) => [l.topic_id, l.field, l.old_value, l.new_value]), [['1001', 'in_sample', 'true', 'false']]);
  assert.equal(google('new@klubpet.ac.th').ok, true);
  assert.equal(google('kid1@klubpet.ac.th').ok, false);
  assert.equal(password('new@klubpet.ac.th', 'secret-1').ok, true);
  for (const bad of [{ email: 'kid2@klubpet.ac.th' }, { email: 'a@gmail.com' }, { name: '' }, { studentId: '9' }, { inSample: undefined }]) assert.equal(save(bad).ok, false, JSON.stringify(bad));
});

test('เข้าด้วยชื่อผู้ใช้ S+รหัสประจำตัวได้โดยไม่ต้องมีอีเมล และนับรหัสผิดรวมกับอีเมล', () => {
  const { asTeacher, password, google, table } = withKids();
  const rows = [kid(5, { email: '' }), kid(1, { email: '' })];
  assert.equal(asTeacher('importStudents', { rows, inSample: true }).data.roster.students.find((s) => s.studentId === '1005').username, 'S1005');
  assert.deepEqual(table('Students').map((s) => s.email), ['kid1@klubpet.ac.th', 'kid2@klubpet.ac.th', 's1005@klubpet.ac.th']); // คนเดิมใช้อีเมลเดิม
  assert.equal(password(' S1005 ', rows[0].password).data.user.studentId, '1005');
  assert.equal(password('s1001', 'secret-1').ok, true);
  assert.equal(google('s1005@klubpet.ac.th').ok, true);
  for (const name of ['1005', 'S9999', 's1005@gmail.com', '']) assert.match(password(name, rows[0].password).error, /ไม่ถูกต้อง/);
  assert.match(asTeacher('importStudents', { rows: [kid(6, { email: 's1007@klubpet.ac.th' }), kid(7, { email: '' })] }).error, /คนที่ 2: อีเมลนี้มีคนอื่นใช้แล้ว/);
  for (const name of ['S1001', 'kid1@klubpet.ac.th', 'S1001', 'kid1@klubpet.ac.th', 'S1001']) password(name, 'wrong');
  for (const name of ['S1001', 'kid1@klubpet.ac.th']) assert.match(password(name, 'secret-1').error, /หลายครั้ง/);
  asTeacher('resetPassword', { studentId: '1001', password: 'new-secret' });
  assert.equal(password('S1001', 'new-secret').ok, true);
});

test('นำออกจากห้อง: งานและบัญชียังอยู่ คนอื่นไม่หาย และนำเข้าใหม่แล้วกลับมาพร้อมข้อมูลเดิม', () => {
  const room = withVideo();
  const before = JSON.stringify(['Students', 'Submissions', 'Progress'].map(room.table));
  const requestId = 'request-leave-1';
  for (let i = 0; i < 2; i++) assert.equal(room.asTeacher('leaveClass', { classId: 'C1', studentId: '1001', requestId }).ok, true);
  assert.deepEqual(room.table('Enrollments').map((e) => e.student_id), ['1002']);
  assert.equal(JSON.stringify(['Students', 'Submissions', 'Progress'].map(room.table)), before);
  assert.deepEqual(room.asTeacher('overview', { classId: 'C1' }).data.students.map((s) => s.studentId), ['1002']);
  assert.equal(room.asTeacher('leaveClass', { classId: 'C1', studentId: '1001' }).ok, false);
  room.asTeacher('importStudents', { rows: [kid(1)], inSample: false });
  assert.equal(room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data.students.find((s) => s.studentId === '1001').versions.length, 1);
  assert.equal(room.table('Students').length, 2);
});

test('นักเรียนใช้ปุ่มของครูไม่ได้', () => {
  const room = withVideo();
  for (const action of ['saveClass', 'saveStudent', 'leaveClass']) assert.match(room.step(room.kids[0], action, '', { classId: 'C1', studentId: '1002' }).error, /ครูเท่านั้น/);
});

test('นักเรียนที่ปิดบัญชีในชีตไม่ทำให้หน้าภาพรวมเปิดไม่ได้', () => {
  const room = withKids();
  room.sheets.get('Students').rows[1][8] = false;
  assert.deepEqual(room.asTeacher('overview', { classId: 'C1' }).data.students.map((s) => s.studentId), ['1002']);
});

test('หนึ่งคำขออ่านชีตครั้งเดียว ถ้าเกินโควตาอ่านทีละแท็บได้ผลเหมือนกัน', () => {
  const room = withVideo();
  const pages = () => [
    ...[['overview', { classId: 'C1' }], ['scores', { classId: 'C1', topicId: 'T0' }], ['studentWork', { studentId: '1001' }], ['roster'], ['topics'], ['exportData', { classId: '' }]].map(([action, data]) => room.asTeacher(action, data)),
    ...['lessons', 'lesson', 'tests'].map((action) => room.call({ action, topicId: 'T0', token: room.kids[0] })),
  ];
  room.hooks.reads = 0;
  room.asTeacher('overview', { classId: 'C1' });
  assert.equal(room.hooks.reads, 1);
  const fast = JSON.stringify(pages());
  room.hooks.sheetsBusy = true;
  room.run('batchFailed = false');
  assert.equal(JSON.stringify(pages()), fast);
  assert.equal(room.run('batchFailed'), true);
});

test('หนึ่งคำขอถามแคชของแต่ละแท็บครั้งเดียว', () => {
  const room = withVideo();
  room.asTeacher('topics');
  room.hooks.gets = 0;
  room.asTeacher('topics');
  assert.ok(room.hooks.gets <= 7, 'ถามแคช ' + room.hooks.gets + ' ครั้ง');
});

test('ส่งงานแล้วได้หน้าเรียนล่าสุดกลับมาเลย ตรงกับที่เปิดใหม่', () => {
  const room = withVideo();
  const reply = room.send(room.kids[0], room.missionOf('T0'), SB3);
  assert.equal(reply.data.missions[0].sent.length, 2);
  assert.deepEqual(reply.data, room.call({ action: 'lesson', topicId: 'T0', token: room.kids[0] }).data);
});

test('ต้นคาบอ่านชีตไม่เกินที่จำเป็น: ล็อกอินและเปิดสรุปอย่างละครั้ง ส่งยอดวิดีโอซ้ำไม่ต้องอ่าน', () => {
  const room = withVideo();
  const [token] = room.kids;
  const reads = (work) => {
    room.hooks.reads = 0;
    assert.equal(work().ok, true);
    return room.hooks.reads;
  };
  assert.equal(reads(() => room.password('kid1@klubpet.ac.th', 'secret-1')), 1);
  assert.equal(reads(() => room.step(token, 'viewSummary', 'T1')), 1);
  room.watch(token, { state: room.state(5) });
  assert.equal(reads(() => room.watch(token, { state: room.state(7) })), 0);
  assert.deepEqual(room.table('VideoProgress').map((p) => p.max_sec), [7]);
});

test('เลขแถววิดีโอที่จำไว้ไม่ตรง ไม่เขียนทับของเพื่อน', () => {
  const room = withVideo();
  const [one, two] = room.kids;
  room.watch(one, { state: room.state(5) });
  room.watch(two, { state: room.state(6) });
  room.cache.set('watchrow_1002_' + room.videoId, '2');
  assert.equal(room.watch(two, { state: room.state(9) }).ok, true);
  assert.deepEqual(room.table('VideoProgress').map((p) => [String(p.student_id), p.max_sec]), [['1001', 5], ['1002', 9]]);
});

test('รหัสประจำตัวผิดรูปแบบ บอกสาเหตุที่รหัส ไม่ใช่ที่อีเมล', () => {
  const room = withKids();
  const reply = room.asTeacher('importStudents', { rows: [kid(5, { studentId: '๑๒๓', email: '' })] });
  assert.match(reply.error, /คนที่ 1: รหัสประจำตัวต้องเป็นตัวเลขหรืออักษรอังกฤษ ตอนนี้เป็น "๑๒๓"/);
});
