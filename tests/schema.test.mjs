// ทดสอบโครงสร้างฐานข้อมูลและข้อมูลตัวอย่าง ด้วยชีตจำลอง
import assert from 'node:assert/strict';
import test from 'node:test';
import { system } from './fake-google.mjs';

const testSystem = () => {
  const sys = system();
  sys.run('setupTest()');
  return sys;
};

test('สร้างครบ 22 แท็บ และไม่แตะแท็บเดิม', () => {
  const { sheets, run } = testSystem();
  assert.equal(Object.keys(run('TABLES')).length, 22);
  assert.equal(sheets.size, 22);
  assert.equal(sheets.get('Settings').rows.length, 4);
});

test('ทุกแท็บมีข้อมูลตัวอย่าง จำนวนช่องตรงหัวตาราง และชนิดข้อมูลตรงคอลัมน์', () => {
  const { run, table, sheets } = testSystem();
  const valueColumns = run('VALUE_COLUMNS');
  for (const [name, columns] of Object.entries(run('TABLES'))) {
    assert.ok(table(name).length > 0, name);
    for (const row of sheets.get(name).rows) assert.equal(row.length, columns.length, name);
    for (const row of table(name)) {
      for (const [column, value] of Object.entries(row)) {
        if (value !== '') assert.equal(typeof value === 'string', !valueColumns.includes(column), `${name}.${column}`);
      }
    }
  }
});

test('รันซ้ำแล้วข้อมูลไม่เพิ่ม', () => {
  const sys = testSystem();
  const count = () => [...sys.sheets.values()].map((s) => s.rows.length).join();
  const before = count();
  sys.run('setupTest()');
  assert.equal(count(), before);
});

test('ระบบจริงใส่ข้อมูลตัวอย่างไม่ได้ และไม่มีแท็บเพิ่ม', () => {
  const sys = system({ name: 'ห้องเรียนออนไลน์ (จริง) - ฐานข้อมูล' });
  assert.throws(() => sys.run('setupTest()'), /เฉพาะระบบทดลอง/);
  assert.equal(sys.sheets.size, 1);
});

test('หัวตารางถูกแก้แล้วต้องหยุด', () => {
  const sys = testSystem();
  sys.sheets.get('TopicScores').rows[0][2] = 'คะแนน';
  assert.throws(() => sys.run('setupTest()'), /TopicScores/);
});

test('รหัสที่อ้างข้ามแท็บมีอยู่จริง', () => {
  const { table } = testSystem();
  const ids = (name, column) => table(name).map((r) => r[column]);
  const known = {
    student_id: ids('Students', 'student_id'),
    class_id: ids('Classes', 'class_id'),
    unit_id: ids('Units', 'unit_id'),
    topic_id: ids('Topics', 'topic_id'),
    video_id: ids('Videos', 'video_id'),
    mission_id: ids('Missions', 'mission_id'),
    test_id: ids('Tests', 'test_id'),
    question_id: ids('Questions', 'question_id'),
    submission_id: ids('Submissions', 'submission_id'),
  };
  const tables = ['Enrollments', 'Topics', 'Videos', 'Missions', 'Tests', 'Progress', 'VideoProgress', 'VideoEvents', 'AccessLog',
    'Submissions', 'TestAttempts', 'Answers', 'TopicScores', 'RubricScores', 'ScoreLog', 'ContentLog'];
  for (const name of tables) {
    for (const row of table(name)) {
      for (const [column, list] of Object.entries(known)) {
        if (row[column]) assert.ok(list.includes(row[column]), `${name}.${column} ${row[column]}`);
      }
    }
  }
});

test('แยก ได้คะแนน ได้ 0 ไม่ส่ง และยังไม่ได้กรอก', () => {
  const scores = testSystem().table('TopicScores').filter((r) => r.topic_id === 'T1').map((r) => [r.score, r.status]);
  assert.deepEqual(scores, [[8, ''], [0, ''], ['', 'not_submitted'], ['', '']]);
});

test('คะแนนเต็มตอน 1-6 รวม 80 และรูบริกมี 4 ด้าน', () => {
  const { table } = testSystem();
  const e1 = table('Topics').filter((t) => ['worksheet', 'practice'].includes(t.kind));
  assert.equal(e1.reduce((sum, t) => sum + t.full_score, 0), 80);
  assert.equal(table('Rubrics').length, 4);
});
