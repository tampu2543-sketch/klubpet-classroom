// ทดสอบแบบทดสอบ: เฉลยไม่รั่ว เก็บทุกครั้ง เวลาที่ใช้ และการแก้ผลข้อตอบสั้น
import assert from 'node:assert/strict';
import test from 'node:test';
import { newRequest, SB3, withVideo } from './room.mjs';

const QUESTIONS = [
  { type: 'choice', question: 'หนึ่ง', options: ['ก', 'ข'], answer: 1 },
  { type: 'short', question: 'สอง', accepted: ['ทำซ้ำ', '40 ก้าว'] },
];

function withTest(questions = QUESTIONS) {
  const room = withVideo();
  const saveTest = (data) => room.asTeacher('saveTest', { unitId: 'U1', title: 'ทบทวน', published: true, questions, ...data });
  const { testId } = saveTest().data;
  const call = (token, action, extra) => room.call({ action, token, testId, requestId: newRequest(), ...extra });
  const take = (token, values, extra) => {
    const { questions: shown } = call(token, 'startTest').data;
    return call(token, 'submitTest', { answers: Object.fromEntries(shown.map((q, i) => [q.questionId, values[i]])), ...extra });
  };
  const attempts = () => room.table('TestAttempts');
  return { ...room, saveTest, testId, call, take, attempts };
}

test('ก่อนส่งไม่มีเฉลย หลังส่งดูเฉลยของตัวเองได้ และนักเรียนไม่เห็นตัวเลขคะแนน', () => {
  const room = withTest();
  const [kid, other] = room.kids;
  const before = JSON.stringify([room.call(kid, 'tests'), room.call(kid, 'startTest')]);
  assert.ok(before.includes('หนึ่ง') && !/ทำซ้ำ|40|"answer"|"accepted"|"key"|"correct"/.test(before));
  assert.match(room.call(kid, 'testReview').error, /ทำแบบทดสอบก่อน/);
  const reply = room.take(kid, [1, 'ไม่รู้']);
  assert.deepEqual(JSON.parse(JSON.stringify(reply)), { ok: true, data: {} });
  assert.deepEqual(room.call(kid, 'testReview').data.map((q) => [q.chosen, q.text, q.correct, q.key]), [[1, '', true, 'ข'], [-1, 'ไม่รู้', false, 'ทำซ้ำ หรือ 40 ก้าว']]);
  assert.match(room.call(other, 'testReview').error, /ทำแบบทดสอบก่อน/);
  assert.deepEqual(JSON.parse(JSON.stringify(room.call(kid, 'tests').data)), [{ testId: room.testId, title: 'ทบทวน', questions: 2, attempts: 1 }]);
});

test('ทำซ้ำเก็บทุกครั้ง ครั้งแรกไม่ถูกทับ และคำขอเดิมไม่เกิดครั้งใหม่แม้แคชหาย', () => {
  const room = withTest();
  const [kid] = room.kids;
  const { questions } = room.call(kid, 'startTest').data;
  const first = { requestId: 'attempt-one', answers: { [questions[0].questionId]: 0, [questions[1].questionId]: null } };
  assert.equal(room.call(kid, 'submitTest', first).ok, true);
  room.cache.delete('done_attempt-one');
  assert.equal(room.call(kid, 'submitTest', first).ok, true);
  assert.equal(room.take(kid, [1, ' 40ก้าว ']).ok, true);
  assert.deepEqual(room.attempts().map((a) => [a.attempt_no, a.correct, a.total]), [[1, 0, 2], [2, 2, 2]]);
  assert.equal(room.table('Answers').filter((a) => a.parent_id === 'attempt-one').length, 2);
});

test('เวลาที่ใช้คิดที่หลังบ้าน เปิดหน้าใหม่นับต่อ ครั้งใหม่เริ่มนับใหม่ และไม่รู้เวลาเริ่มให้เว้นว่าง', () => {
  const room = withTest();
  const [kid] = room.kids;
  room.call(kid, 'startTest');
  const key = `start_1001_${room.testId}`;
  room.cache.set(key, String(Date.now() - 90000));
  room.take(kid, [0, 'x'], { seconds: 1 });
  assert.equal(room.cache.has(key), false);
  room.take(kid, [0, 'x']);
  const { questions } = room.call(kid, 'startTest').data;
  room.cache.delete(key);
  room.call(kid, 'submitTest', { answers: Object.fromEntries(questions.map((q) => [q.questionId, null])) });
  const [a, b, c] = room.attempts();
  assert.ok(a.seconds >= 90 && a.seconds <= 92 && b.seconds <= 2);
  assert.deepEqual([c.seconds, c.started_at], ['', '']);
});

test('ข้อตอบสั้นไม่สนช่องว่าง ตัวพิมพ์ และเลขไทย แต่คำตอบอื่นไม่ถูก', () => {
  const room = withTest([{ type: 'short', question: 'กี่ก้าว', accepted: ['40 ก้าว', 'Loop'] }]);
  const [kid] = room.kids;
  for (const text of ['๔๐ ก้าว', 'LOOP', '=40ก้าว', '4', '', null]) assert.equal(room.take(kid, [text]).ok, true);
  assert.deepEqual(room.attempts().map((a) => a.correct), [1, 1, 1, 0, 0, 0]);
});

test('ครูแก้ผลข้อตอบสั้น: มีผลกับทุกคนที่ตอบเหมือนกันและคนที่ตอบทีหลัง เก็บผลเดิม และลง ScoreLog', () => {
  const room = withTest();
  const [kid, other] = room.kids;
  room.take(kid, [1, 'วน ซ้ำ']);
  room.take(other, [0, 'วนซ้ำ']);
  room.take(other, [0, 'ทำซ้ำ']);
  const results = () => room.asTeacher('testResults', { testId: room.testId, classId: 'C1' }).data;
  const group = results().answers.find((a) => a.answer === 'วน ซ้ำ');
  assert.deepEqual([group.count, group.correct], [2, false]);
  const fix = (correct) => room.asTeacher('fixAnswer', { questionId: group.questionId, answer: group.answer, correct });
  assert.equal(fix(true).ok, true);
  assert.equal(fix(true).ok, true); // กดซ้ำไม่เกิดประวัติซ้ำ
  assert.deepEqual(room.attempts().map((a) => a.correct), [2, 1, 1]);
  assert.deepEqual(room.table('ScoreLog').map((s) => [s.student_id, s.old_value, s.new_value]), [['1001', 'false', 'true'], ['1002', 'false', 'true']]);
  assert.equal(room.table('Answers').filter((a) => a.answer.startsWith('วน')).every((a) => a.auto_correct === false && a.teacher_correct === true), true);
  room.take(kid, [0, 'วนซ้ำ']);
  assert.equal(room.attempts().at(-1).correct, 1);
  assert.deepEqual(results().students.find((s) => s.studentId === '1001').attempts.map((a) => [a.correct, a.total]), [[2, 2], [1, 2]]);
});

test('แก้ข้อสอบหลังมีคนทำต้องยืนยัน ผลเดิมคู่กับคำถามเดิม และคนที่กำลังทำข้อสอบเก่าส่งไม่ได้', () => {
  const room = withTest();
  const [kid, other] = room.kids;
  room.take(kid, [1, 'ทำซ้ำ']);
  const old = room.call(other, 'startTest').data.questions;
  const change = { testId: room.testId, questions: [QUESTIONS[0]] };
  assert.equal(room.saveTest({ testId: room.testId, title: 'ชื่อใหม่' }).data.testId, room.testId); // แก้แค่ชื่อไม่ต้องยืนยัน
  assert.equal(room.saveTest(change).data.learners, 1);
  assert.equal(room.call(kid, 'startTest').data.questions.length, 2);
  assert.equal(room.saveTest({ ...change, confirmed: true }).ok, true);
  assert.match(room.call(other, 'submitTest', { answers: Object.fromEntries(old.map((q) => [q.questionId, null])) }).error, /เพิ่งถูกแก้/);
  assert.deepEqual(room.call(kid, 'testReview').data.map((q) => q.question), ['หนึ่ง', 'สอง']);
  assert.ok(room.table('ContentLog').some((c) => c.topic_id === room.testId && c.field === 'questions'));
});

test('ฉบับร่างนักเรียนไม่เห็นและทำไม่ได้ ข้อสอบไม่ครบบันทึกไม่ได้ และนักเรียนเรียกส่วนของครูไม่ได้', () => {
  const room = withTest();
  const [kid] = room.kids;
  for (const questions of [[], [{ type: 'short', question: 'ก', accepted: [' '] }], [{ type: 'choice', question: 'ก', options: ['1', '2'], answer: -1 }]]) assert.equal(room.saveTest({ questions }).ok, false);
  assert.equal(room.saveTest({ unitId: 'U9' }).ok, false);
  assert.match(room.take(kid, [5, 'ก']).error, /ไม่ถูกต้อง/);
  room.saveTest({ testId: room.testId, published: false });
  assert.deepEqual([...room.call(kid, 'tests').data], []);
  assert.match(room.call(kid, 'startTest').error, /ยังไม่เปิด/);
  assert.match(room.call(kid, 'submitTest', { answers: {} }).error, /ยังไม่เปิด/);
  for (const action of ['testList', 'saveTest', 'testResults', 'fixAnswer', 'fillSampleTest']) assert.match(room.call(kid, action).error, /ครูเท่านั้น/);
  assert.match(room.asTeacher('startTest', { testId: room.testId }).error, /นักเรียน/);
});

test('ทั้งห้องส่งแบบทดสอบและชิ้นงานพร้อมกัน เขียนครั้งเดียว ครบและไม่ปนกัน', () => {
  const room = withTest();
  const { missionId, tokens } = room.asTeacher('startLoadTest').data;
  const submit = (i) => (i % 2 ? room.take(tokens[i], [1, 'ทำซ้ำ']) : room.send(tokens[i], missionId, SB3));
  let next = 0;
  let writes = 0;
  room.hooks.onFlush = () => { writes++; };
  room.hooks.beforeLock = () => { if (next < 34) assert.equal(submit(++next).ok, true); };
  assert.equal(submit(0).ok, true);
  const load = (rows) => rows.filter((r) => r.student_id.startsWith('load'));
  assert.deepEqual([load(room.attempts()).length, load(room.table('Submissions')).length, writes], [17, 18, 1]);
  assert.ok(load(room.attempts()).every((a) => a.correct === 2 && a.attempt_no === 1));
  assert.equal(load(room.table('Answers')).length, 34);
});

test('จำจำนวนครั้งของทั้งห้องไว้ แต่ส่งแล้วเห็นทันที และคนที่อ่านค้างก่อนส่งทับด้วยของเก่าไม่ได้', () => {
  const room = withTest();
  const [kid, other] = room.kids;
  const count = (token) => room.call(token, 'tests').data[0].attempts;
  assert.equal(count(kid), 0);
  room.hooks.reads = 0;
  assert.equal(count(other), 0);
  assert.equal(room.hooks.reads, 0);
  room.run("var oldKey = 'attempts_' + CacheService.getScriptCache().get('attempts_version')");
  assert.equal(room.take(kid, [1, 'x']).ok, true);
  room.run("CacheService.getScriptCache().put(oldKey, '{}', 60)");
  assert.deepEqual([count(kid), count(other)], [1, 0]);
});
