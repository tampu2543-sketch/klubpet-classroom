// เส้นทางของ API: หน้าเว็บส่ง { action, token, ...ข้อมูล } มาที่นี่ที่เดียว

const PUBLIC_ACTIONS = {
  ping: () => ({ ready: true }),
  loginGoogle: (req) => loginGoogle(req),
  loginPassword: (req) => loginPassword(req),
};

const USER_ACTIONS = {
  whoami: (req, user) => profile(user),
  logout: (req) => logout(req.token),
  lessons: (req, user) => lessons(user),
  lesson: (req, user) => lesson(req.topicId, user),
  image: (req, user) => image(req.topicId, user),
  viewSummary: (req, user) => viewSummary(req, user),
  accept: (req, user) => acceptAndShow(req, user),
  submit: (req, user) => submitAndShow(req, user),
  watch: (req, user) => watch(req, user),
  tests: (req, user) => publishedTests(user),
  startTest: (req, user) => startTest(req.testId, user),
  submitTest: (req, user) => submitTest(req, user),
  testReview: (req, user) => testReview(req.testId, user),
};

const TEACHER_ACTIONS = {
  roster: () => roster(),
  createClass: (req) => withRoster(once(req.requestId, () => createClass(req))),
  saveClass: (req) => withRoster(once(req.requestId, () => saveClass(req))),
  importStudents: (req) => withRoster(once(req.requestId, () => importStudents(req))),
  saveStudent: (req) => withRoster(once(req.requestId, () => saveStudent(req))),
  leaveClass: (req) => withRoster(once(req.requestId, () => leaveClass(req))),
  resetPassword: (req) => once(req.requestId, () => resetPassword(req)),
  overview: (req) => overview(req.classId),
  exportData: (req) => exportData(req),
  backupStatus: () => backupStatus(),
  backupNow: () => backupNow(),
  usage: (req) => usage(req.classId),
  studentWork: (req) => studentWork(req.studentId),
  submissionFile: (req) => submissionFile(req.submissionId),
  scores: (req) => scores(req),
  saveScores: (req) => once(req.requestId, () => saveScores(req)),
  testList: () => testList(),
  saveTest: (req) => ({ ...once(req.requestId, () => saveTest(req)), ...testList() }),
  testResults: (req) => testResults(req),
  fixAnswer: (req) => once(req.requestId, () => fixAnswer(req)),
  rubric: () => rubricText(),
  saveRubric: (req) => once(req.requestId, () => saveRubric(req)),
  unlockTestRubric: (req) => once(req.requestId, () => unlockTestRubric()),
  unlock: (req) => once(req.requestId, () => unlock(req)),
  topics: () => topicList(),
  saveTopic: (req) => ({ ...once(req.requestId, () => saveTopic(req)), topics: topicList() }),
  fillSampleLessons: (req) => once(req.requestId, () => fillSampleLessons()),
  fillSampleTest: (req) => once(req.requestId, () => fillSampleTest()),
  startLoadTest: (req) => once(req.requestId, () => startLoadTest()),
};

// ส่งรายชื่อล่าสุดกลับไปด้วย หน้าเว็บจะได้ไม่ต้องเรียกอีกครั้ง
const withRoster = (reply) => ({ ...reply, roster: roster() });

function doPost(e) {
  try {
    forgetTables();
    return json({ ok: true, data: route(JSON.parse(e.postData.contents)) });
  } catch (err) {
    if (!err.userMessage) console.error(err.stack);
    return json({
      ok: false,
      error: err.userMessage || 'ระบบขัดข้อง ลองใหม่อีกครั้ง',
      retry: !err.userMessage,
      expired: !!err.expired,
    });
  }
}

function route(req) {
  const has = (actions) => Object.prototype.hasOwnProperty.call(actions, req.action);
  if (has(PUBLIC_ACTIONS)) return PUBLIC_ACTIONS[req.action](req);

  const user = requireUser(req.token);
  if (has(USER_ACTIONS)) return USER_ACTIONS[req.action](req, user);
  if (has(TEACHER_ACTIONS)) {
    if (user.role !== 'teacher') throw userError('หน้านี้สำหรับครูเท่านั้น');
    return TEACHER_ACTIONS[req.action](req);
  }
  throw userError('ไม่รู้จักคำสั่งนี้');
}

function json(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

// ข้อผิดพลาดที่แสดงให้ผู้ใช้เห็นได้ และไม่ต้องส่งซ้ำ
function userError(message) {
  const err = new Error(message);
  err.userMessage = message;
  return err;
}
