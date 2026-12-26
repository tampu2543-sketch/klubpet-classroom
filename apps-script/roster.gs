// ห้องเรียนและรายชื่อนักเรียน เรียกได้เฉพาะครู

const MAX_IMPORT_ROWS = 200;

function activeClasses() {
  return readTable('Classes').filter((c) => c.active === true);
}

function roster() {
  const enrollments = readTable('Enrollments');
  const students = readTable('Students').filter((s) => s.active === true).map((s) => ({
    studentId: String(s.student_id),
    name: s.name,
    nickname: s.nickname,
    email: s.email,
    inSample: s.in_sample,
    hasPassword: s.password_hash !== '',
    classIds: enrollments.filter((e) => String(e.student_id) === String(s.student_id)).map((e) => e.class_id),
  }));
  students.sort((a, b) => a.studentId.localeCompare(b.studentId, 'en', { numeric: true }));
  return { classes: activeClasses().map((c) => ({ classId: c.class_id, name: c.name, subject: c.subject })), students };
}

function createClass(req) {
  const name = cleanText(req.name, 'ชื่อห้อง');
  const subject = cleanText(req.subject, 'ชื่อวิชา');
  const classes = readTable('Classes');
  if (classes.some((c) => c.name === name && c.subject === subject)) throw userError('มีห้องนี้แล้ว');
  const classId = 'C' + nextNumber(classes.map((c) => c.class_id));
  writeTable('Classes', [...classes, { class_id: classId, name, subject, active: true }]);
  return { classId };
}

// เพิ่มนักเรียนใหม่ และแก้ชื่อหรืออีเมลของคนเดิม ถ้ามีแถวใดผิดจะไม่บันทึกเลย
function importStudents(req) {
  const students = readTable('Students');
  const enrollments = readTable('Enrollments');
  const rows = checkImport(req.rows, students, activeClasses());
  rows.sort((a, b) => a.studentId.localeCompare(b.studentId, 'en', { numeric: true }));

  let code = nextNumber(students.map((s) => s.research_code));
  const added = [];
  for (const row of rows) {
    let student = students.find((s) => String(s.student_id) === row.studentId);
    if (!student) {
      student = {
        student_id: row.studentId,
        research_code: 'S' + String(code++).padStart(2, '0'),
        in_sample: req.inSample === true,
        active: true,
        ...newPassword(row.password),
      };
      students.push(student);
      added.push(row.studentId);
    }
    Object.assign(student, { name: row.name, nickname: row.nickname, email: row.email });
    for (const classId of row.classIds) {
      const enrolled = enrollments.some((e) => e.class_id === classId && String(e.student_id) === row.studentId);
      if (!enrolled) enrollments.push({ class_id: classId, student_id: row.studentId });
    }
  }
  writeTable('Students', students);
  writeTable('Enrollments', enrollments);
  clearCached('Enrollments');
  return { added, updated: rows.length - added.length };
}

function checkImport(rawRows, students, classes) {
  if (!Array.isArray(rawRows) || !rawRows.length) throw userError('ไม่มีรายชื่อให้นำเข้า');
  if (rawRows.length > MAX_IMPORT_ROWS) throw userError('นำเข้าได้ครั้งละไม่เกิน ' + MAX_IMPORT_ROWS + ' คน');

  const errors = [];
  const ids = new Set();
  const emailOwner = new Map(students.map((s) => [String(s.email).toLowerCase(), String(s.student_id)]));
  emailOwner.set(teacherEmail(), 'teacher');
  const rows = rawRows.map((raw, i) => {
    try {
      const row = {
        studentId: cleanText(raw.studentId, 'รหัสประจำตัว'),
        name: cleanText(raw.name, 'ชื่อ'),
        nickname: raw.nickname ? cleanText(raw.nickname, 'ชื่อเล่น') : '',
        email: cleanText(raw.email, 'อีเมล').toLowerCase(),
        password: raw.password,
        classIds: classes.filter((c) => c.name === String(raw.className).trim()).map((c) => c.class_id),
      };
      if (!/^\w{1,20}$/.test(row.studentId)) throw userError('รหัสประจำตัวต้องเป็นตัวเลขหรืออักษรอังกฤษ');
      if (!/^[\w.+-]+@[\w.-]+$/.test(row.email) || !row.email.endsWith('@' + SCHOOL_DOMAIN)) throw userError('ต้องใช้อีเมล @' + SCHOOL_DOMAIN);
      if (!row.classIds.length) throw userError('ไม่พบห้อง "' + String(raw.className).trim() + '" ให้สร้างห้องก่อน');
      if (ids.has(row.studentId)) throw userError('รหัสประจำตัวซ้ำในไฟล์');
      if ((emailOwner.get(row.email) || row.studentId) !== row.studentId) throw userError('อีเมลนี้มีคนอื่นใช้แล้ว');
      ids.add(row.studentId);
      emailOwner.set(row.email, row.studentId);
      return row;
    } catch (err) {
      if (!err.userMessage) throw err;
      errors.push('คนที่ ' + (i + 1) + ': ' + err.userMessage);
    }
  });
  if (errors.length) throw userError(errors.slice(0, 10).join('\n') + (errors.length > 10 ? '\nและอีก ' + (errors.length - 10) + ' คน' : ''));
  return rows;
}

function resetPassword(req) {
  const students = readTable('Students');
  const student = students.find((s) => String(s.student_id) === String(req.studentId));
  if (!student) throw userError('ไม่พบนักเรียนคนนี้');
  Object.assign(student, newPassword(req.password));
  writeTable('Students', students);
  const cache = CacheService.getScriptCache();
  cache.put('reset_' + student.student_id, String(Date.now()), SESSION_SECONDS);
  cache.remove('wrong_' + String(student.email).toLowerCase());
  return {};
}

function newPassword(password) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 50) throw userError('รหัสผ่านต้องยาว 6 ถึง 50 ตัว');
  const salt = Utilities.getUuid();
  return { password_salt: salt, password_hash: hashPassword(password, salt) };
}

// ข้อความสั้นที่ครูกรอก กันช่องว่างและข้อความที่ชีตจะอ่านเป็นสูตร
function cleanText(value, label) {
  const text = String(value === undefined ? '' : value).trim();
  if (!text) throw userError('ยังไม่ได้ใส่' + label);
  if (text.length > 100) throw userError(label + 'ยาวเกินไป');
  if (/^[=+@-]/.test(text)) throw userError(label + 'ห้ามขึ้นต้นด้วยเครื่องหมาย');
  return text;
}

// ข้อความยาวที่ขึ้นบรรทัดใหม่ได้
function longText(value, label, max) {
  const text = String(value === undefined ? '' : value).trim();
  if (!text) throw userError('ยังไม่ได้ใส่' + label);
  if (text.length > max) throw userError(label + 'ยาวเกิน ' + max + ' ตัวอักษร');
  if (text.startsWith('=')) throw userError(label + 'ห้ามขึ้นต้นด้วยเครื่องหมาย =');
  return text;
}

// เลขถัดไปของรหัสอย่าง C1 หรือ S01
function nextNumber(codes) {
  return Math.max(0, ...codes.map((code) => Number(String(code).slice(1)) || 0)) + 1;
}
