// ล็อกอินและเซสชัน

const GOOGLE_CLIENT_ID = '531566331761-fptcg4ikj0b1aleh0qtgedsp5c7njdl1.apps.googleusercontent.com'; // ต้องตรงกับ docs/js/config.js
const SCHOOL_DOMAIN = 'klubpet.ac.th';
const SESSION_SECONDS = 6 * 60 * 60;
const MAX_WRONG_PASSWORDS = 5;
const WRONG_PASSWORD_SECONDS = 10 * 60;

function loginGoogle(req) {
  const email = verifyGoogleToken(req.idToken);
  if (email === teacherEmail()) return startSession({ role: 'teacher', email });
  const student = findStudent(email);
  if (!student) throw userError('ไม่พบอีเมลนี้ในรายชื่อนักเรียน ติดต่อครู');
  return startStudentSession(student, email, req);
}

// นักเรียนเท่านั้น ครูใช้ปุ่มกูเกิล ช่อง email รับได้ทั้งชื่อผู้ใช้และอีเมล
function loginPassword(req) {
  const name = String(req.email).trim().toLowerCase().slice(0, 100);
  const student = findStudent(name);
  const cache = CacheService.getScriptCache();
  const wrongKey = 'wrong_' + (student ? username(student.student_id) : name); // สลับชื่อผู้ใช้กับอีเมลแล้วยังนับรวมกัน
  const wrong = Number(cache.get(wrongKey));
  if (wrong >= MAX_WRONG_PASSWORDS) throw userError('ใส่รหัสผิดหลายครั้ง รอ 10 นาทีแล้วลองใหม่ หรือบอกคุณครู');

  if (!student || !student.password_hash || hashPassword(req.password, student.password_salt) !== student.password_hash) {
    cache.put(wrongKey, String(wrong + 1), WRONG_PASSWORD_SECONDS);
    throw userError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง ไม่เป็นไรนะ ลองพิมพ์ใหม่ช้า ๆ');
  }
  cache.remove(wrongKey);
  return startStudentSession(student, student.email, req);
}

// นับการเข้าใช้หนึ่งครั้งต่อหนึ่งล็อกอิน เน็ตสะดุดแล้วส่งซ้ำไม่นับเพิ่ม
function startStudentSession(student, email, req) {
  const studentId = String(student.student_id);
  const session = startSession({ role: 'student', email, studentId }); // ทำก่อนล็อก จึงใช้ข้อมูลที่อ่านแล้ว ไม่ต้องอ่านชีตรอบสอง
  logAccess(studentId, req);
  return session;
}

function teacherEmail() {
  return getSetting('teacher_email').toLowerCase();
}

// ชื่อผู้ใช้ของนักเรียนคือ s ตามด้วยรหัสประจำตัว ตรงกับอีเมลโรงเรียนที่จะได้ในอนาคต
function username(studentId) {
  return 's' + String(studentId).toLowerCase();
}

// name คืออีเมลหรือชื่อผู้ใช้ ตัวพิมพ์เล็ก
function findStudent(name) {
  return readTable('Students').find((s) => s.active === true && [String(s.email).toLowerCase(), username(s.student_id)].includes(name));
}

// กุญแจลับอยู่ใน Script Properties ชีตหลุดอย่างเดียวจึงเดารหัสไม่ได้ ถ้ากุญแจหายต้องตั้งรหัสใหม่ทุกคน
function hashPassword(password, salt) {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('PASSWORD_KEY');
  if (!key) {
    key = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('PASSWORD_KEY', key);
  }
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(salt + ':' + password, key, Utilities.Charset.UTF_8));
}

function startSession(user) {
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('session_' + token, JSON.stringify({ ...user, at: Date.now() }), SESSION_SECONDS);
  return { token, user: profile(user) };
}

function requireUser(token) {
  const cache = CacheService.getScriptCache();
  const user = JSON.parse(cache.get('session_' + token) || 'null');
  // ครูตั้งรหัสใหม่แล้ว เซสชันเดิมของนักเรียนคนนั้นใช้ไม่ได้
  if (!user || (user.studentId && Number(cache.get('reset_' + user.studentId)) >= user.at)) {
    const err = userError('หมดเวลาใช้งาน เข้าสู่ระบบอีกครั้งนะ');
    err.expired = true;
    throw err;
  }
  return user;
}

function logout(token) {
  CacheService.getScriptCache().remove('session_' + token);
  return {};
}

// ข้อมูลของตัวเองที่หน้าเว็บใช้แสดง
function profile(user) {
  if (user.role === 'teacher') return withRoster({ role: 'teacher' });
  const student = readTable('Students').find((s) => String(s.student_id) === user.studentId);
  const classIds = readTable('Enrollments').filter((e) => String(e.student_id) === user.studentId).map((e) => e.class_id);
  return {
    role: 'student',
    studentId: user.studentId,
    name: student.name,
    nickname: student.nickname,
    classes: activeClasses().filter((c) => classIds.includes(c.class_id)).map((c) => c.name),
  };
}

// กูเกิลตรวจลายเซ็นให้ ที่เหลือเราตรวจเอง
function verifyGoogleToken(idToken) {
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'post',
    payload: { id_token: String(idToken) },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 500) throw new Error('tokeninfo ' + res.getResponseCode());
  if (res.getResponseCode() !== 200) throw userError('ล็อกอินไม่สำเร็จ ลองใหม่อีกครั้ง');

  const claims = JSON.parse(res.getContentText());
  const valid = GOOGLE_CLIENT_ID !== ''
    && claims.aud === GOOGLE_CLIENT_ID
    && ['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
    && Number(claims.exp) * 1000 > Date.now()
    && String(claims.email_verified) === 'true';
  if (!valid) throw userError('ล็อกอินไม่สำเร็จ ลองใหม่อีกครั้ง');
  if (claims.hd !== SCHOOL_DOMAIN) throw userError('ใช้ได้เฉพาะอีเมลของโรงเรียน');
  return claims.email.toLowerCase();
}
