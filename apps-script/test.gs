// แบบทดสอบ แยกจากภารกิจ ทำซ้ำได้และเก็บทุกครั้ง ครั้งแรกคือคะแนนที่ใช้ในงานวิจัย

const START_TTL_SEC = 6 * 3600;

const isRight = (a) => (a.teacher_correct === '' ? a.auto_correct : a.teacher_correct) === true; // ผลที่ครูแก้มาก่อนผลตรวจอัตโนมัติ

// เทียบคำตอบสั้นโดยไม่สนช่องว่าง ตัวพิมพ์เล็กใหญ่ และเลขไทย
function plainAnswer(text) {
  return String(text).normalize('NFKC').toLowerCase().replace(/\s/g, '').replace(/[๐-๙]/g, (d) => d.charCodeAt(0) - 0x0e50);
}

const attemptsOf = (studentId, testId) => readTable('TestAttempts').filter((a) => String(a.student_id) === studentId && a.test_id === testId);

// ---------- นักเรียน: ไม่ส่งตัวเลขคะแนน และไม่ส่งเฉลยก่อนส่งคำตอบ ----------

// จำนวนครั้งที่ทำของทั้งห้อง จำไว้ 1 นาที ชื่อที่จำเปลี่ยนทุกครั้งที่มีคนส่ง คนที่อ่านค้างอยู่จึงเอาของเก่ามาทับไม่ได้
function attemptCounts() {
  const cache = CacheService.getScriptCache();
  const key = 'attempts_' + cache.get('attempts_version');
  const cached = cache.get(key);
  if (cached) return JSON.parse(cached);
  const counts = {};
  for (const a of readTable('TestAttempts')) {
    const id = a.student_id + ' ' + a.test_id;
    counts[id] = (counts[id] || 0) + 1;
  }
  try {
    cache.put(key, JSON.stringify(counts), 60);
  } catch (err) {
    console.log('จำนวนครั้งที่ทำใหญ่เกินแคช 100 KB จึงอ่านจากชีตทุกครั้ง');
  }
  return counts;
}

// ต้องเรียกหลังข้อมูลลงชีตแล้ว และก่อนตอบว่าสำเร็จ
function clearAttemptCounts() {
  CacheService.getScriptCache().put('attempts_version', Utilities.getUuid(), SESSION_SECONDS);
}

function publishedTests(user) {
  const counts = attemptCounts();
  return readCached('Tests').filter((t) => t.published === true).map((t) => ({
    testId: t.test_id,
    title: t.title,
    questions: activeQuestions(t.test_id).length,
    attempts: counts[user.studentId + ' ' + t.test_id] || 0,
  }));
}

function openTest(testId, user) {
  if (user.role !== 'student') throw userError('ทำแบบทดสอบได้เฉพาะนักเรียน');
  const test = readCached('Tests').find((t) => t.test_id === testId && t.published === true);
  if (!test) throw userError('แบบทดสอบนี้ยังไม่เปิด');
  return test;
}

const startKey = (testId, user) => 'start_' + user.studentId + '_' + testId;

// จับเวลาที่หลังบ้าน เปิดหน้าใหม่ระหว่างทำยังนับต่อจากเดิม
function startTest(testId, user) {
  const test = openTest(testId, user);
  const cache = CacheService.getScriptCache();
  const key = startKey(testId, user);
  if (!cache.get(key)) cache.put(key, String(Date.now()), START_TTL_SEC);
  return { title: test.title, questions: activeQuestions(testId).map(questionText) };
}

const questionText = (q) => ({ questionId: q.question_id, type: q.type, question: q.question, options: q.type === 'choice' ? JSON.parse(q.options) : [] });

function submitTest(req, user) {
  checkRequestId(req.requestId);
  openTest(req.testId, user);
  const cache = CacheService.getScriptCache();
  const key = startKey(req.testId, user);
  if (!hasId('TestAttempts', req.requestId)) {
    const now = Date.now();
    const start = Number(cache.get(key)); // ไม่มีเมื่อเปิดค้างเกิน 6 ชั่วโมง เวลาที่ใช้จึงเว้นว่าง
    const answers = testAnswers(req, user.studentId);
    saveTogether({
      kind: 'test',
      answers,
      row: {
        attempt_id: req.requestId, student_id: user.studentId, test_id: req.testId, attempt_no: 0,
        started_at: start ? isoAt(start) : '', submitted_at: isoAt(now), seconds: start ? Math.round((now - start) / 1000) : '', correct: 0, total: answers.length,
      },
    });
  }
  else clearAttemptCounts();
  cache.remove(key);
  return {};
}

// ข้อที่เว้นว่างเก็บเป็นช่องว่างและนับว่ายังไม่ถูก
function testAnswers(req, studentId) {
  const given = req.answers || {};
  return activeQuestions(req.testId).map((q) => {
    const value = given[q.question_id];
    if (value === undefined) throw userError('แบบทดสอบนี้เพิ่งถูกแก้ กลับไปเปิดใหม่อีกครั้ง');
    const choice = q.type === 'choice';
    if (choice && value !== null && !(Number.isInteger(value) && value >= 0 && value < JSON.parse(q.options).length)) throw userError('คำตอบไม่ถูกต้อง');
    const answer = value === null ? '' : choice ? String(value) : String(value).trim().replace(/^=+/, '').slice(0, 200);
    const right = answer !== '' && (choice ? answer === String(q.answer) : JSON.parse(q.answer).some((a) => plainAnswer(a) === plainAnswer(answer)));
    return { parent_id: req.requestId, student_id: studentId, question_id: q.question_id, answer, auto_correct: right, teacher_correct: '' };
  });
}

// ต้องเรียกภายในล็อก คืนรหัสที่รับไม่ได้ (ไม่มี เพราะทำซ้ำได้เสมอ)
function writeAttempts(items) {
  const rows = readTable('TestAttempts');
  const known = new Set(rows.map((a) => a.attempt_id));
  const added = items.filter((i) => !known.has(i.row.attempt_id));
  if (!added.length) return [];
  // คำตอบที่ครูเคยแก้ผลไว้ ใช้ผลเดียวกันกับทุกคนที่ตอบเหมือนกัน
  const sameAnswer = (a) => a.question_id + ' ' + plainAnswer(a.answer);
  const decided = new Map(readTable('Answers').filter((a) => a.teacher_correct !== '').map((a) => [sameAnswer(a), a.teacher_correct]));
  for (const { row, answers } of added) {
    row.attempt_no = rows.filter((a) => String(a.student_id) === row.student_id && a.test_id === row.test_id).length + 1;
    answers.forEach((a) => { if (decided.has(sameAnswer(a))) a.teacher_correct = decided.get(sameAnswer(a)); });
    row.correct = answers.filter(isRight).length;
    rows.push(row);
  }
  appendAnswers(added);
  appendRows('TestAttempts', added.map((i) => i.row));
  return [];
}

// เฉลยรายข้อของครั้งล่าสุด เห็นได้หลังส่งแล้วเท่านั้น
function testReview(testId, user) {
  const last = attemptsOf(user.studentId, testId).pop();
  if (!last) throw userError('ทำแบบทดสอบก่อน จึงดูเฉลยได้');
  const questions = new Map(readTable('Questions').filter((q) => q.parent_id === testId).map((q) => [q.question_id, q]));
  return readTable('Answers').filter((a) => a.parent_id === last.attempt_id).map((a) => {
    const q = questions.get(a.question_id);
    const choice = q.type === 'choice';
    return {
      ...questionText(q), chosen: choice && a.answer !== '' ? Number(a.answer) : -1, text: choice ? '' : String(a.answer),
      correct: isRight(a), key: choice ? JSON.parse(q.options)[Number(q.answer)] : JSON.parse(q.answer).join(' หรือ '),
    };
  });
}

// ---------- ครู ----------

function testList() {
  const attempts = readTable('TestAttempts');
  return {
    units: readTable('Units').map((u) => ({ unitId: u.unit_id, title: u.title })),
    tests: readTable('Tests').map((t) => ({
      testId: t.test_id,
      unitId: t.unit_id,
      title: t.title,
      published: t.published === true,
      learners: new Set(attempts.filter((a) => a.test_id === t.test_id).map((a) => String(a.student_id))).size,
      questions: activeQuestions(t.test_id).map((q) => (q.type === 'choice'
        ? { type: 'choice', question: q.question, options: JSON.parse(q.options), answer: Number(q.answer) }
        : { type: 'short', question: q.question, options: [], accepted: JSON.parse(q.answer) })),
    })),
  };
}

// ข้อที่แก้ได้รหัสใหม่ คำตอบเดิมจึงยังคู่กับคำถามเดิม ถ้ามีคนทำแล้วต้องยืนยันก่อน
function saveTest(req) {
  const tests = readTable('Tests');
  const questions = readTable('Questions');
  const wanted = { title: cleanText(req.title, 'ชื่อแบบทดสอบ'), unit_id: req.unitId, published: req.published === true };
  if (!readTable('Units').some((u) => u.unit_id === req.unitId)) throw userError('ไม่พบหน่วยนี้');
  let test = tests.find((t) => t.test_id === req.testId);
  if (req.testId && !test) throw userError('ไม่พบแบบทดสอบนี้');
  if (!test) {
    test = { test_id: 'X' + nextNumber(tests.map((t) => t.test_id)), unit_id: '', title: '', published: false };
    tests.push(test);
  }
  const list = checkQuestions(req.questions, '', true);
  const before = replaceQuestions(questions, test.test_id, list);
  if (before !== null && req.confirmed !== true) {
    const learners = new Set(readTable('TestAttempts').filter((a) => a.test_id === test.test_id).map((a) => String(a.student_id))).size;
    if (learners) return { learners };
  }

  const changes = Object.keys(wanted).filter((field) => wanted[field] !== test[field]).map((field) => [field, test[field], wanted[field]]);
  if (before !== null) {
    changes.push(['questions', before, list.length + ' ข้อ']);
    writeTable('Questions', questions);
  }
  Object.assign(test, wanted);
  writeTable('Tests', tests);
  logContent(test.test_id, changes);
  clearCached('Tests', 'Questions');
  return { testId: test.test_id };
}

// ผลของห้อง และคำตอบสั้นทุกแบบที่นักเรียนพิมพ์ ให้ครูตรวจทานผลอัตโนมัติ
function testResults(req) {
  const attempts = readTable('TestAttempts').filter((a) => a.test_id === req.testId);
  const shorts = new Map(readTable('Questions').filter((q) => q.parent_id === req.testId && q.type === 'short').map((q) => [q.question_id, q]));
  const groups = new Map();
  for (const a of readTable('Answers').filter((a) => shorts.has(a.question_id) && a.answer !== '')) {
    const key = a.question_id + ' ' + plainAnswer(a.answer);
    if (!groups.has(key)) groups.set(key, { questionId: a.question_id, question: shorts.get(a.question_id).question, answer: String(a.answer), count: 0, correct: isRight(a), fixed: a.teacher_correct !== '' });
    groups.get(key).count++;
  }
  return {
    students: readTable('Enrollments').filter((e) => e.class_id === req.classId).map((e) => ({
      studentId: String(e.student_id),
      attempts: attempts.filter((a) => String(a.student_id) === String(e.student_id)).map((a) => ({ correct: a.correct, total: a.total, seconds: a.seconds })),
    })),
    answers: [...groups.values()],
  };
}

// แก้ผลของคำตอบสั้นหนึ่งแบบ มีผลกับทุกคนที่ตอบเหมือนกัน ผลอัตโนมัติเดิมยังเก็บไว้ และทุกการแก้ลง ScoreLog
function fixAnswer(req) {
  const question = readTable('Questions').find((q) => q.question_id === req.questionId && q.type === 'short');
  if (!question || typeof req.correct !== 'boolean' || !plainAnswer(req.answer)) throw userError('แก้ผลได้เฉพาะข้อตอบสั้น');
  const answers = readTable('Answers');
  const changed = answers.filter((a) => a.question_id === req.questionId && plainAnswer(a.answer) === plainAnswer(req.answer) && isRight(a) !== req.correct);
  if (!changed.length) return {};
  changed.forEach((a) => { a.teacher_correct = req.correct; });

  const attempts = readTable('TestAttempts');
  const changedIds = new Set(changed.map((a) => a.parent_id));
  attempts.filter((t) => changedIds.has(t.attempt_id)).forEach((t) => { t.correct = answers.filter((a) => a.parent_id === t.attempt_id && isRight(a)).length; });
  writeTable('Answers', answers);
  writeTable('TestAttempts', attempts);
  appendRows('ScoreLog', changed.map((a) => ({
    at: isoAt(Date.now()), student_id: a.student_id, topic_id: question.parent_id, field: a.parent_id + '.' + a.question_id, old_value: String(!req.correct), new_value: String(req.correct),
  })));
  return {};
}
