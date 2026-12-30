// ทดสอบภาพรวมห้อง ค่าเฉลี่ย E1/E2 และการแก้รูบริก
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { SB3, withVideo } from './room.mjs';

const page = vm.createContext({});
page.sum = (list) => list.reduce((a, b) => a + b, 0);
vm.runInContext(`const mean = (l) => sum(l) / l.length, PASS_RUBRIC = 13, isTask = (t) => ['pretest_work', 'project'].includes(t.kind);
${readFileSync(new URL('../docs/js/overview.js', import.meta.url), 'utf8')}`, page);
const TOPICS = [{ kind: 'pretest_work', fullScore: 16, title: 'ก่อนเรียน' }, ...[10, 15, 15, 15, 15, 10].map((fullScore, i) => ({ kind: 'practice', sort: i + 1, fullScore, hasVideo: true })), { kind: 'project', fullScore: 16 }];
const kidWith = (scores, project, inSample = true) => ({ scores, project, inSample });

test('ค่าเฉลี่ยไม่นับคะแนนที่ยังไม่มีเป็นศูนย์ ศูนย์จริงนับ และไม่รวมคนนอกกลุ่มตัวอย่าง', () => {
  const full = [10, 15, 15, 15, 15, 10];
  const summary = page.classSummary(TOPICS, [
    kidWith(full, 16), kidWith([0, 0, 0, 0, 0, 0], 8), kidWith([10, '', 15, 15, 15, 10], ''), kidWith(full, 16, false)]);
  assert.deepEqual([summary.fullScore, summary.e1.percent, summary.e1.scored, summary.e1.total], [80, 50, 2, 3]);
  assert.deepEqual([summary.e2.percent, summary.e2.scored, summary.passed, summary.onlySample], [75, 2, 1, true]);
  const empty = page.classSummary(TOPICS, [kidWith(Array(6).fill(''), '', false)]);
  assert.deepEqual([empty.e1.percent, empty.e2.percent, empty.e1.total, empty.onlySample], [null, null, 1, false]);
});

test('ภาพรวมจากหลังบ้าน: สถานะ งานที่ส่ง คะแนน และเฉพาะครู', () => {
  const room = withVideo();
  const [kid] = room.kids;
  room.watch(kid, { state: room.state(30) });
  room.asTeacher('saveScores', { topicId: 'T1', rows: [{ studentId: '1001', score: 0 }, { studentId: '1002', score: '', status: 'not_submitted' }] });
  const { topics, students } = room.asTeacher('overview', { classId: 'C1' }).data;
  const [a, b] = students;
  assert.deepEqual([a.topics[0].state, a.topics[0].sent, a.topics[1].learned, a.topics[7].state], ['done', true, false, 'draft']);
  assert.deepEqual([[...a.scores], [...b.scores], a.project, a.inSample], [[0, '', '', '', '', ''], ['', '', '', '', '', ''], '', true]);
  assert.equal(page.stuckAt(topics, a), '');
  room.lesson(kid);
  room.step(kid, 'viewSummary', 'T1');
  assert.equal(page.stuckAt(topics, room.asTeacher('overview', { classId: 'C1' }).data.students[0]), 'ตอน 1: ดูวิดีโอยังไม่ครบ');
  for (const action of ['overview', 'rubric', 'saveRubric', 'unlockTestRubric']) assert.match(room.step(kid, action).error, /ครูเท่านั้น/);
});

test('แก้รูบริกเป็นฉบับใหม่ ฉบับเดิมยังอยู่ ให้คะแนนแล้วล็อก และคะแนนเก็บเลขฉบับ', () => {
  const room = withVideo();
  const { version, locked, dimensions } = JSON.parse(JSON.stringify(room.asTeacher('rubric').data));
  assert.deepEqual([version, locked], [1, false]);
  const save = (list, v = version) => room.asTeacher('saveRubric', { version: v, dimensions: list });
  assert.equal(save(dimensions).data.version, 1);
  assert.equal(save(dimensions.slice(1)).ok, false);
  assert.equal(save([{ ...dimensions[0], levels: ['', 'ข', 'ค', 'ง'] }, ...dimensions.slice(1)]).ok, false);
  const original = JSON.stringify(room.table('Rubrics'));
  const changed = [{ title: 'ด้านใหม่', levels: ['หนึ่ง', 'สอง', 'สาม', 'สี่'] }, ...dimensions.slice(1)];
  assert.equal(save(changed).data.version, 2);
  assert.match(save(dimensions).error, /หน้าอื่น/); // หน้าที่เปิดค้างไว้เขียนทับไม่ได้
  assert.equal(JSON.stringify(room.table('Rubrics').slice(0, 4)), original);
  assert.deepEqual([...room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data.rubric[0].levels], ['หนึ่ง', 'สอง', 'สาม', 'สี่']);
  const { submissionId } = room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data.students[0].versions[0];
  const grade = (rubricVersion) => room.asTeacher('saveScores', { topicId: 'T0', rubricVersion, rows: [{ studentId: '1001', submissionId, levels: [4, 3, 2, 1] }] });
  assert.match(grade(1).error, /เกณฑ์รูบริกถูกแก้/); // หน้าตรวจที่เปิดค้างยังแสดงเกณฑ์เดิม
  assert.equal(room.table('RubricScores').length, 0);
  assert.equal(grade(2).ok, true);
  assert.equal(room.table('RubricScores')[0].rubric_version, 2);
  assert.deepEqual(room.table('Rubrics').map((r) => r.locked), [false, false, false, false, true, true, true, true]);
  assert.match(save(dimensions, 2).error, /แก้ไม่ได้/);
  assert.equal(room.send(room.kids[0], room.missionOf('T0'), SB3).ok, true);
});

test('นับชิ้นงานรอตรวจต่อเรื่องตรงกันทั้งหน้าภาพรวมและหน้าตรวจ', () => {
  const room = withVideo();
  const waiting = (action = 'overview') => room.asTeacher(action, { classId: 'C1', topicId: 'T0' }).data.waiting;
  assert.deepEqual([...waiting()], [2, 0, 0, 0, 0, 0, 0, 0]);
  const { submissionId } = room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data.students[0].versions[0];
  assert.equal(room.asTeacher('saveScores', { topicId: 'T0', rubricVersion: 1, rows: [{ studentId: '1001', submissionId, levels: [4, 3, 2, 1] }] }).ok, true);
  assert.equal(waiting()[0], 1);
  room.send(room.kids[0], room.missionOf('T0'), SB3); // ส่งฉบับใหม่หลังตรวจ ต้องกลับมารอตรวจ
  assert.deepEqual([waiting()[0], waiting('scores')[0]], [2, 2]);
  room.asTeacher('leaveClass', { classId: 'C1', studentId: '1002' });
  assert.equal(waiting()[0], 1);
});
