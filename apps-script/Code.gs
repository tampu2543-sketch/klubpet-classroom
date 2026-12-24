// เส้นทางของ API: หน้าเว็บส่ง { action, token, ...ข้อมูล } มาที่นี่ที่เดียว

const PUBLIC_ACTIONS = {
  ping: () => ({ ready: true }),
  loginGoogle: (req) => loginGoogle(req.idToken),
};

const USER_ACTIONS = {
  whoami: (req, user) => user,
};

const TEACHER_ACTIONS = {
  checkFolders: () => checkFolders(),
  loadTest: (req) => loadTest(req.requestId),
  loadTestCount: (req) => ({ rows: countRows('LoadTest', req.runId) }),
};

function doPost(e) {
  try {
    return json({ ok: true, data: route(JSON.parse(e.postData.contents)) });
  } catch (err) {
    if (!err.userMessage) console.error(err.stack);
    return json({ ok: false, error: err.userMessage || 'ระบบขัดข้อง ลองใหม่อีกครั้ง', retry: !err.userMessage });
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

// จำลองการบันทึกงานหนึ่งครั้ง คืนเวลาเริ่มและจบเพื่อดูว่ารันซ้อนกันจริงกี่คำขอ
function loadTest(requestId) {
  const start = Date.now();
  appendOnce('LoadTest', requestId, [isoNow()]);
  return { start, end: Date.now() };
}
