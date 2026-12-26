// ทดสอบภารกิจ การส่งงาน และการให้คะแนน
import assert from 'node:assert/strict';
import test from 'node:test';
import { CLIP, SB3, withVideo } from './room.mjs';

const CHOICE = { type: 'choice', prompt: 'ตอบคำถาม', required: true, questions: [
  { question: 'หนึ่ง', options: ['ก', 'ข'], answer: 0 }, { question: 'สอง', options: ['1/2', '1/3', '1/4'], answer: 2 }] };
const SHORT = { type: 'short', prompt: 'เล่าสั้น ๆ', required: false };
const scoreRow = (room, id, topicId = 'T1') => room.table('TopicScores').find((s) => s.student_id === id && s.topic_id === topicId);
const starsOf = (room, id, topicId) => room.table('Progress').find((p) => p.student_id === id && p.topic_id === topicId)?.work_stars;
let count = 0;
// เหมือนหน้าเว็บ: ส่งรหัสฉบับที่เห็นไปด้วย
const seen = (room, topicId, studentId) => room.asTeacher('scores', { classId: 'C1', topicId }).data.students.find((s) => s.studentId === studentId)?.versions.at(-1)?.submissionId || '';
const grade = (room, topicId, ...rows) => room.asTeacher('saveScores', { requestId: `grade-${++count}-xx`, topicId, rubricVersion: 1, rows: rows.map((r) => ({ submissionId: seen(room, topicId, r.studentId), ...r })) });

function withMissions() {
  const room = withVideo();
  room.save('T1', { missions: [CHOICE, SHORT] });
  room.save('T2');
  room.save('T3');
  const learn = (token, topicId) => { room.step(token, 'viewSummary', topicId); room.step(token, 'accept', topicId); };
  const missions = (token, topicId = 'T1') => room.step(token, 'lesson', topicId).data.missions;
  const answer = (token, values, extra) => {
    const [quiz] = missions(token);
    return room.send(token, quiz.missionId, { answers: Object.fromEntries(quiz.questions.map((q, i) => [q.questionId, values[i]])), ...extra });
  };
  return { ...room, learn, missions, answer };
}

test('ชิ้นงานก่อนเรียนต้องส่งก่อน ตอนที่ 1 จึงเปิด โดยไม่ต้องรอคะแนน', () => {
  const room = withVideo();
  room.sheets.get('Submissions').rows.splice(1);
  for (const row of room.sheets.get('Progress').rows.slice(1)) row[7] = '';
  assert.match(room.states(room.kids[0]), /^learning locked/);
  assert.equal(room.send(room.kids[0], room.missionOf('T0'), SB3).ok, true);
  assert.match(room.states(room.kids[0]), /^done new/);
  assert.match(room.states(room.kids[1]), /^learning locked/);
});

test('เฉลยไม่ถูกส่งไปก่อนส่งคำตอบ และเห็นถูกผิดรายข้อหลังส่งแล้วเท่านั้น', () => {
  const room = withMissions();
  const [kid, other] = room.kids;
  assert.deepEqual(room.missions(kid), []);
  room.learn(kid, 'T1');
  const before = JSON.stringify(room.step(kid, 'lesson', 'T1'));
  assert.ok(before.includes('หนึ่ง') && !/"answer"|"correct"/.test(before));
  assert.match(room.answer(kid, [0]).error, /ครบทุกข้อ/);
  assert.match(room.answer(kid, [0, 9]).error, /ครบทุกข้อ/);
  assert.match(room.states(kid), /^done learning locked/);
  assert.equal(room.answer(kid, [0, 1]).ok, true);
  assert.deepEqual(room.missions(kid)[0].questions.map((q) => [q.chosen, q.correct]), [[0, true], [1, false]]);
  assert.match(room.answer(kid, [0, 2]).error, /แก้ไม่ได้/);
  assert.match(room.states(kid), /^done done new/); // ภารกิจไม่บังคับที่เหลือไม่ขวาง
  room.learn(other, 'T1');
  assert.ok(!('correct' in room.missions(other)[0].questions[0]));
});

test('ส่งงานซ้ำด้วยรหัสเดิมไม่เพิ่มฉบับ ส่งใหม่เป็นฉบับใหม่ และของเดิมยังอยู่', () => {
  const room = withVideo();
  const [kid] = room.kids;
  const id = room.missionOf('T0');
  const files = room.files.length;
  room.send(kid, id, { ...SB3, requestId: 'send-same-1' });
  room.send(kid, id, { ...SB3, requestId: 'send-same-1' });
  room.cache.clear();
  room.google.claims = {};
  const token = room.password('kid1@klubpet.ac.th', 'secret-1').data.token;
  assert.equal(room.send(token, id, { ...SB3, requestId: 'send-same-1' }).ok, true); // แคชหมดแล้ว ยังรู้จากชีต
  const mine = room.table('Submissions').filter((s) => s.student_id === '1001');
  assert.deepEqual(mine.map((s) => s.version), [1, 2]);
  assert.notEqual(mine[0].file_id, mine[1].file_id);
  assert.equal(room.files.length, files + 1);
  assert.equal(room.step(token, 'lesson', 'T0').data.missions[0].sent.length, 2);
});

test('รับเฉพาะไฟล์ชนิดที่กำหนด ไม่เกิน 10 MB และส่งในเรื่องที่เปิดแล้วเท่านั้น', () => {
  const room = withMissions();
  const [kid] = room.kids;
  const id = room.missionOf('T0');
  for (const bad of [{ file: '/9j/AAAA' }, { fileName: 'งาน.zip' }, { file: '' }, { file: 'UEsDB' + 'A'.repeat(14e6) }]) {
    assert.equal(room.send(kid, id, { ...SB3, ...bad }).ok, false, JSON.stringify(bad).slice(0, 60));
  }
  assert.match(room.send(kid, room.missionOf('T2'), SB3).error, /ยังไม่เปิด/);
  assert.match(room.send(kid, room.missionOf('T1', 'short'), { text: 'x' }).error, /เข้าใจแล้ว/);
  room.learn(kid, 'T1');
  assert.match(room.send(kid, room.missionOf('T1', 'short'), { text: '=1+1' }).error, /เครื่องหมาย =/);
  assert.equal(room.send(kid, room.missionOf('T1', 'short'), { text: 'ล้างมือ\nเช็ดมือ' }).ok, true);
  assert.equal(room.asTeacher('submit', { missionId: id, ...SB3 }).ok, false);
});

test('35 คนส่งพร้อมกัน: ไฟล์ขึ้นไดรฟ์นอกล็อก คนละหนึ่งแถว ส่งคำขอเดิมซ้ำแถวไม่เพิ่ม', () => {
  const room = withVideo();
  const { missionId, tokens } = room.asTeacher('startLoadTest').data;
  const before = room.files.length;
  const sendAll = () => tokens.forEach((token, i) => assert.equal(room.send(token, missionId, { ...SB3, requestId: `load-request-${i}` }).ok, true));
  sendAll();
  sendAll();
  const rows = room.table('Submissions').filter((s) => s.student_id.startsWith('load'));
  assert.deepEqual([tokens.length, rows.length, new Set(rows.map((s) => s.student_id)).size], [35, 35, 35]);
  const files = room.files.slice(before);
  assert.deepEqual([files.length, files.some((f) => f.inLock)], [35, false]);
  assert.match(room.step(room.kids[0], 'startLoadTest').error, /ครูเท่านั้น/);
});

test('คนที่ได้ล็อกเขียนให้คนที่รออยู่ครบในครั้งเดียว ไม่ซ้ำ ไม่หาย และแต่ละคนได้ฉบับของตัวเอง', () => {
  const room = withVideo();
  const { missionId, tokens } = room.asTeacher('startLoadTest').data;
  const submit = (i) => room.send(tokens[i], missionId, { ...SB3, requestId: `together-${i}` });
  // คนที่ i ฝากงานแล้วกำลังรอล็อก ระหว่างนั้นคนถัดไปส่งเข้ามา คนสุดท้ายจึงได้ล็อกก่อนโดยมีทุกคนรออยู่
  let next = 0;
  let writes = 0;
  room.hooks.onFlush = () => { writes++; };
  room.hooks.beforeLock = () => { if (next < 34) assert.equal(submit(++next).ok, true); };
  assert.equal(submit(0).ok, true);
  room.hooks.beforeLock = null;
  const rows = room.table('Submissions').filter((s) => s.student_id.startsWith('load'));
  assert.deepEqual([rows.length, new Set(rows.map((s) => s.student_id)).size, new Set(rows.map((s) => s.file_id)).size, writes], [35, 35, 35, 1]);
  assert.ok(rows.every((s) => s.version === 1 && s.submission_id === `together-${Number(s.student_id.slice(4)) - 1}`));
  assert.equal(room.table('Progress').filter((p) => p.student_id.startsWith('load') && p.missions_done_at !== '').length, 35);
  assert.equal([...room.cache.keys()].some((k) => k.startsWith('pending_')), false);
});

test('ของที่ฝากในแคชหาย หรือเขียนชีตล้มเหลว ไม่มีใครได้คำตอบว่าสำเร็จโดยไม่มีแถว', () => {
  const room = withVideo();
  const [kid, other] = room.kids;
  const id = room.missionOf('T0');
  const count = (requestId) => room.table('Submissions').filter((s) => s.submission_id === requestId).length;
  room.hooks.beforeLock = () => {
    room.hooks.beforeLock = () => room.cache.delete('pending_1001');
    assert.equal(room.send(other, id, { ...SB3, requestId: 'lost-other' }).ok, true);
  };
  assert.equal(room.send(kid, id, { ...SB3, requestId: 'lost-mine' }).ok, true);
  assert.deepEqual([count('lost-mine'), count('lost-other')], [1, 1]);
  room.hooks.beforeLock = null;
  room.hooks.onFlush = () => { throw new Error('ชีตขัดข้อง'); };
  assert.deepEqual([room.send(kid, id, { ...SB3, requestId: 'broken-1' }).ok, room.cache.has('done_broken-1')], [false, false]);
  assert.equal(room.step(kid, 'viewSummary', 'T0', { requestId: 'broken-2' }).ok, false);
  assert.equal(room.cache.has('done_broken-2'), false);
  room.hooks.onFlush = null;
  assert.equal(room.send(kid, id, { ...SB3, requestId: 'broken-1' }).ok, true);
  assert.equal(count('broken-1'), 1);
});

test('ส่งใหม่หลังครูตรวจ: คะแนนเดิมไม่หาย และครูเห็นว่ามีฉบับใหม่', () => {
  const room = withVideo();
  const [kid] = room.kids;
  grade(room, 'T0', { studentId: '1001', levels: [4, 4, 3, 3] });
  const find = () => room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data.students[0];
  assert.equal(find().gradedId, find().versions.at(-1).submissionId);
  room.send(kid, room.missionOf('T0'), SB3);
  const after = find();
  assert.deepEqual([after.levels, after.versions.length, after.gradedId === after.versions[0].submissionId], [[4, 4, 3, 3], 2, true]);
});

test('มีวิดีโอ: ต้องดูจบและส่งภารกิจบังคับครบทั้งสองอย่าง เรื่องถัดไปจึงเปิด โดยไม่มีคะแนน', () => {
  const room = withVideo();
  const [kid] = room.kids;
  room.save('T1', { hasVideo: true, videos: [CLIP], missions: [SHORT, { ...SHORT, prompt: 'ข้อบังคับ', required: true }] });
  room.save('T2');
  const must = room.table('Missions').find((m) => m.prompt === 'ข้อบังคับ').mission_id;
  assert.match(room.send(kid, must, { text: 'ก' }).error, /ดูวิดีโอ/);
  room.watch(kid, {});
  room.passed(120);
  assert.equal(room.watch(kid, { state: room.state(100, { done: true }) }).data.progress.done, true);
  assert.match(room.states(kid), /^done new locked|^done learning locked/);
  assert.equal(room.send(kid, must, { text: 'ก' }).ok, true);
  assert.match(room.states(kid), /^done done new/);
  assert.equal(room.table('TopicScores').length, 0);
});

test('ดาวงานปัดเศษ และไม่ต่ำกว่า 5 เมื่อส่งแล้ว', () => {
  const { run } = withVideo();
  const stars = (score, full, sent = true) => run(`workStars(${JSON.stringify(score)}, ${full}, ${sent})`);
  assert.deepEqual([stars(13, 15), stars(12, 15), stars(7, 15), stars(0, 15), stars(15, 15), stars(13, 16), stars('', 15), stars(0, 15, false)], [9, 8, 5, 5, 10, 8, '', 0]);
});

test('รูปที่ย่อแล้วเป็น .jpg ชื่อไฟล์จึงเปลี่ยนตาม', () => {
  const room = withVideo();
  room.save('T1', { missions: [{ type: 'image', prompt: 'ส่งรูป', required: true }] });
  const [kid] = room.kids;
  room.step(kid, 'accept', 'T1');
  assert.equal(room.send(kid, room.missionOf('T1', 'image'), { file: '/9j/AAAA', fileName: 'หน้าจอ.png' }).ok, true);
  assert.equal(room.table('Submissions').at(-1).file_name, 'หน้าจอ.jpg');
});

test('นักเรียนเรียกงาน คะแนน และไฟล์ของครูไม่ได้', () => {
  const room = withVideo();
  const [{ submission_id: submissionId }] = room.table('Submissions');
  for (const [action, data] of Object.entries({ studentWork: { studentId: '1001' }, submissionFile: { submissionId }, scores: { classId: 'C1', topicId: 'T0' }, saveScores: { topicId: 'T1', rows: [] } })) {
    assert.match(room.step(room.kids[0], action, 'T0', data).error, /ครูเท่านั้น/, action);
    assert.equal(room.asTeacher(action, { topicId: 'T0', ...data }).ok, action !== 'saveScores', action);
  }
  assert.equal(room.asTeacher('submissionFile', { submissionId }).data.data.split(',')[1], SB3.file);
});

test('แก้ภารกิจ: มีคนส่งแล้วต้องยืนยัน และคำตอบเดิมคู่กับคำถามเดิม', () => {
  const room = withMissions();
  const [kid] = room.kids;
  room.learn(kid, 'T1');
  room.answer(kid, [0, 2]);
  const [quiz, short] = room.asTeacher('topics').data[1].missions;
  assert.deepEqual(quiz.questions.map((q) => q.answer), [0, 2]);
  const edited = { ...quiz, questions: [{ question: 'ใหม่', options: ['ก', 'ข'], answer: 1 }] };
  assert.deepEqual(room.save('T1', { missions: [edited, short] }), { learners: 1 });
  room.save('T1', { missions: [edited, short], confirmed: true });
  assert.deepEqual(room.missions(kid)[0].questions.map((q) => q.question), ['หนึ่ง', 'สอง']);
  room.save('T1', { missions: [], confirmed: true });
  assert.equal(room.table('Submissions').filter((s) => s.mission_id === quiz.missionId).length, 1);
  assert.equal(room.table('Answers').length, 2);
  assert.equal(room.asTeacher('studentWork', { studentId: '1001' }).data.submissions.at(-1).answers[1].answer, '1/4');
});

test('ข้อสอบไม่ครบบันทึกไม่ได้ และชิ้นงาน .sb3 ของตอน 2–5 เป็นภารกิจบังคับเสมอ', () => {
  const room = withVideo();
  const save = (missions, topicId = 'T1') => room.asTeacher('saveTopic', { topicId, title: 'x', summary: 'x', imageSize: 480, fullScore: 10, hasVideo: false, videos: [], confirmed: true, missions });
  const quiz = (q) => [{ ...CHOICE, questions: [{ question: 'ถาม', options: ['ก', 'ข'], answer: 0, ...q }] }];
  for (const bad of [quiz({ question: ' ' }), quiz({ options: ['ก'] }), quiz({ options: ['ก', ''] }), quiz({ answer: -1 }), quiz({ answer: 2 }), [{ ...CHOICE, questions: [] }], [{ ...SHORT, prompt: '' }], [{ ...SHORT, type: 'game' }]]) {
    assert.equal(save(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(save([{ main: true, type: 'image', prompt: 'ทำงาน', required: false }], 'T2').ok, true);
  const rows = room.table('Missions').filter((m) => m.topic_id === 'T2');
  assert.deepEqual(rows.map((m) => [m.type, m.required, m.counts_e1, m.prompt]), [['sb3', true, true, 'ทำงาน']]);
});

test('E1: ว่าง ศูนย์ และไม่ส่ง แยกกัน ห้ามเกินคะแนนเต็ม และดาวคิดตามกติกา', () => {
  const room = withVideo();
  const reply = grade(room, 'T1', { studentId: '1001', score: 0 }, { studentId: '1002', score: '', status: 'not_submitted' });
  assert.deepEqual(reply.data.stars, { 1001: 5, 1002: 0 });
  assert.deepEqual([scoreRow(room, '1001').score, scoreRow(room, '1002').score, scoreRow(room, '1002').status], [0, '', 'not_submitted']);
  assert.equal(grade(room, 'T1', { studentId: '1001', score: 9 }).data.stars['1001'], 9);
  assert.equal(grade(room, 'T1', { studentId: '1001', score: '' }).data.stars['1001'], '');
  for (const bad of [{ score: 11 }, { score: -1 }, { score: 1.5 }, { score: '5' }, { score: null }, { score: 5, status: 'not_submitted' }, { studentId: '9999', score: 5 }, { score: 5, helpLevel: 4 }, { score: 5, bonus: 2 }, { score: 5, bonus: 1 }]) {
    assert.equal(grade(room, 'T1', { studentId: '1001', ...bad }).ok, false, JSON.stringify(bad));
  }
  assert.equal(grade(room, 'T2', { studentId: '1001', score: '', status: 'not_submitted' }).ok, false);
  assert.equal(grade(room, 'T2', { studentId: '1001', score: 0 }).data.stars['1001'], 0); // ไม่ได้ส่งงาน
  assert.deepEqual(room.table('ScoreLog').filter((l) => l.student_id === '1001' && l.topic_id === 'T1').map((l) => [l.field, l.old_value, l.new_value]),
    [['score', '', '0'], ['score', '0', '9'], ['score', '9', '']]);
  assert.match(room.asTeacher('saveTopic', { topicId: 'T1', title: 'x', summary: 'x', imageSize: 480, fullScore: 12, hasVideo: false, videos: [], confirmed: true }).ok ? 'ok' : 'error', /ok/);
  grade(room, 'T1', { studentId: '1001', score: 9 });
  assert.match(room.asTeacher('saveTopic', { topicId: 'T1', title: 'x', summary: 'x', imageSize: 480, fullScore: 10, hasVideo: false, videos: [], confirmed: true }).error, /เปลี่ยนคะแนนเต็มไม่ได้/);
});

test('นักเรียนส่งฉบับใหม่ระหว่างครูตรวจ: คะแนนเป็นของฉบับที่ครูเห็น และขึ้นว่ามีฉบับใหม่', () => {
  const room = withMissions();
  const [kid] = room.kids;
  room.learn(kid, 'T1');
  room.answer(kid, [0, 2]);
  room.finish(kid, 'T2');
  const work = { T0: { levels: [4, 4, 3, 3] }, T2: { score: 8 } };
  for (const [topicId, points] of Object.entries(work)) {
    const find = () => room.asTeacher('scores', { classId: 'C1', topicId }).data.students[0];
    const first = seen(room, topicId, '1001'); // ครูเปิดหน้าตรวจ เห็นฉบับนี้
    assert.equal(room.send(kid, room.missionOf(topicId), SB3).ok, true); // แล้วนักเรียนส่งใหม่ก่อนครูกดบันทึก
    const reply = grade(room, topicId, { studentId: '1001', submissionId: first, ...points });
    const latest = seen(room, topicId, '1001');
    assert.notEqual(latest, first);
    assert.equal(reply.data.versions['1001'].at(-1).submissionId, latest); // หน้าเว็บรู้ทันทีว่ามีฉบับใหม่กว่า
    assert.deepEqual([find().gradedId, find().versions.length], [first, 2]);
    assert.equal(room.table(topicId === 'T0' ? 'RubricScores' : 'TopicScores').find((r) => r.topic_id === topicId).submission_id, first);
    grade(room, topicId, { studentId: '1001', ...points }); // ตรวจฉบับใหม่แล้วจึงหายจากรอตรวจ
    assert.equal(find().gradedId, latest);
  }
});

test('รหัสฉบับต้องเป็นงานนี้ของนักเรียนคนนี้ และไม่เดาให้ถ้าไม่ส่งมา', () => {
  const room = withVideo();
  const [, other] = room.kids;
  room.send(other, room.missionOf('T0'), SB3);
  const levels = [4, 4, 3, 3];
  for (const submissionId of [undefined, '', 'no-such-id', seen(room, 'T0', '1002')]) assert.equal(grade(room, 'T0', { studentId: '1001', submissionId, levels }).ok, false);
  assert.equal(room.table('RubricScores').length, 0);
});

test('รูบริก: ครบ 4 ด้าน เฉพาะคนที่ส่ง ล็อกเกณฑ์เมื่อให้คะแนนแรก และก่อนเรียนไม่มีดาว', () => {
  const room = withVideo();
  const good = { studentId: '1001', levels: [4, 3, 2, 1], helpLevel: 1, note: 'ช่วยดูบล็อกวนซ้ำ' };
  assert.equal(grade(room, 'T0', { ...good, levels: [4, 3, 2] }).ok, false);
  assert.equal(grade(room, 'T0', { ...good, levels: [4, 3, 2, 5] }).ok, false);
  assert.equal(room.table('Rubrics')[0].locked, false);
  assert.deepEqual(grade(room, 'T0', good).data.stars, {});
  assert.equal(room.table('Rubrics').every((r) => r.locked), true);
  const [row] = room.table('RubricScores');
  assert.deepEqual([row.d1, row.d4, row.rubric_version, row.help_level, row.submission_id], [4, 1, 1, 1, room.table('Submissions').find((s) => s.student_id === '1001').submission_id]);
  assert.equal(starsOf(room, '1001', 'T0'), '');
  assert.match(grade(room, 'T7', good).error, /ยังไม่ส่งงาน/);
  const { students, rubric } = room.asTeacher('scores', { classId: 'C1', topicId: 'T0' }).data;
  assert.equal(rubric.length, 4);
  assert.deepEqual(students.map((s) => s.levels), [[4, 3, 2, 1], []]);
});

test('ชิ้นงานที่ส่งแล้วได้อย่างน้อย 5 ดาว ดาวโบนัสแยกคอลัมน์ และส่งซ้ำไม่บันทึกประวัติซ้ำ', () => {
  const room = withMissions();
  const [kid] = room.kids;
  room.learn(kid, 'T1');
  room.answer(kid, [0, 2]);
  room.finish(kid, 'T2');
  assert.equal(room.step(kid, 'lessons').data[2].workSent, true);
  const req = { requestId: 'grade-same', topicId: 'T2', rows: [{ studentId: '1001', submissionId: seen(room, 'T2', '1001'), score: 1, bonus: 1, helpLevel: '', note: '' }] };
  assert.equal(room.asTeacher('saveScores', req).data.stars['1001'], 5);
  room.asTeacher('saveScores', req);
  const row = room.table('Progress').find((p) => p.student_id === '1001' && p.topic_id === 'T2');
  assert.deepEqual([row.work_stars, row.bonus_stars, row.video_stars], [5, 1, '']);
  assert.notEqual(row.missions_done_at, '');
  assert.deepEqual(room.table('ScoreLog').map((l) => l.field), ['score', 'bonus_stars']);
  assert.deepEqual(room.step(kid, 'lessons').data[2].stars, [0, 5, 1]);
});
