// ห้องเรียนและรายชื่อนักเรียน เรียกได้เฉพาะครู

const MAX_IMPORT_ROWS = 200;

function activeClasses() {
  return readTable('Classes').filter((c) => c.active === true);
}

function roster() {
  const enrollments = readTable('Enrollments');
  const students = readTable('Students').filter((s) => s.active === true).map((s) => ({
    studentId: String(s.student_id),
    username: username(s.student_id).toUpperCase(),
    name: s.name,
    nickname: s.nickname,
    email: s.email,
    inSample: s.in_sample,
    hasPassword: s.password_hash !== '',
    classIds: enrollments.filter((e) => String(e.student_id) === String(s.student_id)).map((e) => e.class_id),
  }));
  students.sort((a, b) => a.studentId.localeCompare(b.studentId, 'en', { numeric: true }));
  const classes = readTable('Classes').map((c) => ({ classId: c.class_id, name: c.name, subject: c.subject, active: c.active === true }));
  return { classes: classes.filter((c) => c.active), hiddenClasses: classes.filter((c) => !c.active), students };
}

const sameClass = (classes, name, subject) => classes.find((c) => c.name === name && c.subject === subject);

function createClass(req) {
  const name = cleanText(req.name, 'ชื่อห้อง');
  const subject = cleanText(req.subject, 'ชื่อวิชา');
  const classes = readTable('Classes');
  const same = sameClass(classes, name, subject);
  if (same) throw userError(same.active === true ? 'มีห้องนี้แล้ว' : 'มีห้องนี้แล้วแต่ซ่อนอยู่ กดแสดงห้องแทน');
  const classId = 'C' + nextNumber(classes.map((c) => c.class_id));
  writeTable('Classes', [...classes, { class_id: classId, name, subject, active: true }]);
  return { classId };
}

// แก้ชื่อห้อง ซ่อน หรือแสดงอีกครั้ง ข้อมูลของนักเรียนในห้องไม่เปลี่ยน
function saveClass(req) {
  const classes = readTable('Classes');
  const room = classes.find((c) => c.class_id === req.classId);
  if (!room || typeof req.active !== 'boolean') throw userError('ไม่พบห้องนี้');
  const next = { name: cleanText(req.name, 'ชื่อห้อง'), subject: cleanText(req.subject, 'ชื่อวิชา'), active: req.active };
  const same = sameClass(classes.filter((c) => c !== room), next.name, next.subject);
  if (same) throw userError('มีห้องชื่อนี้แล้ว');
  Object.assign(room, next);
  writeTable('Classes', classes);
  return {};
}

// แก้ข้อมูลนักเรียนหนึ่งคน รหัสประจำตัวและรหัสวิจัยแก้ไม่ได้ เพราะงานและคะแนนผูกอยู่
function saveStudent(req) {
  const students = readTable('Students');
  const student = students.find((s) => String(s.student_id) === req.studentId);
  if (!student || typeof req.inSample !== 'boolean') throw userError('ไม่พบนักเรียนคนนี้');
  const next = { ...checkPerson(req, req.studentId, emailOwners(students)), in_sample: req.inSample };
  if (next.in_sample !== student.in_sample) logContent(req.studentId, [['in_sample', student.in_sample, next.in_sample]]);
  Object.assign(student, next);
  writeTable('Students', students);
  return {};
}

// เอาออกจากห้องอย่างเดียว บัญชี งาน และคะแนนยังอยู่ นำเข้ารหัสเดิมอีกครั้งก็กลับมา
function leaveClass(req) {
  const index = readTable('Enrollments').findIndex((e) => e.class_id === req.classId && String(e.student_id) === req.studentId);
  if (index < 0) throw userError('นักเรียนคนนี้ไม่ได้อยู่ในห้องนี้');
  openDb().getSheetByName('Enrollments').deleteRow(index + 2);
  clearCached('Enrollments');
  return {};
}

// รหัสของเจ้าของอีเมลแต่ละอัน
function emailOwners(students) {
  return new Map([...students.map((s) => [String(s.email).toLowerCase(), String(s.student_id)]), [teacherEmail(), 'teacher']]);
}

// ไม่ใส่อีเมลมา ใช้อีเมลเดิม ถ้ายังไม่มีใช้อีเมลโรงเรียนที่จะได้ในอนาคต
function checkPerson(raw, studentId, emailOwner, oldEmail) {
  const person = {
    name: cleanText(raw.name, 'ชื่อ'),
    nickname: raw.nickname ? cleanText(raw.nickname, 'ชื่อเล่น') : '',
    email: cleanText(raw.email || oldEmail || username(studentId) + '@' + SCHOOL_DOMAIN, 'อีเมล').toLowerCase(),
  };
  if (!/^[\w.+-]+@[\w.-]+$/.test(person.email) || !person.email.endsWith('@' + SCHOOL_DOMAIN)) throw userError('ต้องใช้อีเมล @' + SCHOOL_DOMAIN);
  if ((emailOwner.get(person.email) || studentId) !== studentId) throw userError('อีเมลนี้มีคนอื่นใช้แล้ว');
  return person;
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
  const emailOwner = emailOwners(students);
  const rows = rawRows.map((raw, i) => {
    try {
      const studentId = cleanText(raw.studentId, 'รหัสประจำตัว');
      if (!/^\w{1,20}$/.test(studentId)) throw userError('รหัสประจำตัวต้องเป็นตัวเลขหรืออักษรอังกฤษ ตอนนี้เป็น "' + studentId + '"');
      const row = {
        studentId,
        ...checkPerson(raw, studentId, emailOwner, (students.find((s) => String(s.student_id) === studentId) || {}).email),
        password: checkPassword(raw.password),
        classIds: classes.filter((c) => c.name === String(raw.className).trim()).map((c) => c.class_id),
      };
      if (!row.classIds.length) throw userError('ไม่พบห้อง "' + String(raw.className).trim() + '" ให้สร้างห้องก่อน');
      if (ids.has(row.studentId)) throw userError('รหัสประจำตัวซ้ำในไฟล์');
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
  cache.remove('wrong_' + username(student.student_id));
  return {};
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 6 || password.length > 50) throw userError('รหัสผ่านต้องยาว 6 ถึง 50 ตัว');
  return password;
}

function newPassword(password) {
  const salt = Utilities.getUuid();
  return { password_salt: salt, password_hash: hashPassword(checkPassword(password), salt) };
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
