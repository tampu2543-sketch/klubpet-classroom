// หน้าครู: สร้างห้อง นำเข้ารายชื่อ และตั้งรหัสผ่านสำรองใหม่

const IMPORT_COLUMNS = ['รหัสประจำตัว', 'ชื่อ', 'ชื่อเล่น', 'อีเมล', 'ชั้น/ห้อง'];

function studentsPage() {
  return el('div', { className: 'stack' }, studentList(), importForm(), classForm());
}

function studentList() {
  const students = roster.students.filter((s) => s.classIds.includes(classId));
  if (!students.length) return el('p', { className: 'panel' }, 'ห้องนี้ยังไม่มีนักเรียน');
  return table(['เลขที่', 'รหัสประจำตัว', 'ชื่อ', 'ชื่อเล่น', 'อีเมล', 'กลุ่มตัวอย่าง', 'รหัสผ่านสำรอง'],
    students.map((s, i) => [String(i + 1), s.studentId, s.name, s.nickname, s.email, s.inSample ? 'ใช่' : 'ไม่ใช่',
      el('button', { className: 'btn', type: 'button', onclick: (e) => askNewPassword(s, e.target) }, s.hasPassword ? 'รีเซ็ตรหัส' : 'ตั้งรหัส')]));
}

function askNewPassword(student, button) {
  const password = prompt(`รหัสผ่านใหม่ของ ${student.name} (อย่างน้อย 6 ตัว) จดไว้ก่อนกดตกลง เพราะเปิดดูทีหลังไม่ได้`, randomPassword());
  if (password === null) return;
  const message = el('p', { className: 'message', role: 'status' });
  button.after(message);
  busy(button, message, 'กำลังบันทึก...', async () => {
    await saveApi('resetPassword', { studentId: student.studentId, password });
    student.hasPassword = true;
    return 'ตั้งรหัสใหม่แล้ว';
  });
}

function classForm() {
  const name = el('input', { required: true, maxLength: 40, placeholder: 'ป.4/1' });
  const subject = el('input', { required: true, maxLength: 40, value: 'วิทยาการคำนวณ' });
  const button = el('button', { className: 'btn btn-blue' }, 'สร้างห้อง');
  const message = el('p', { className: 'message', role: 'status' });
  const onsubmit = (event) => {
    event.preventDefault();
    busy(button, message, 'กำลังสร้าง...', async () => {
      const created = await saveApi('createClass', { name: name.value, subject: subject.value });
      classId = created.classId;
      await loadRoster();
      render();
    });
  };
  return el('form', { className: 'panel stack', onsubmit }, el('h3', {}, 'สร้างห้อง'),
    el('div', { className: 'row' }, el('label', {}, 'ชื่อห้อง', name), el('label', {}, 'วิชา', subject), button), message);
}

function importForm() {
  const text = el('textarea', { rows: 6, placeholder: IMPORT_COLUMNS.join(', '), oninput: preview });
  const file = el('input', { type: 'file', accept: '.csv,.txt', onchange: async () => {
    if (!file.files[0]) return;
    text.value = decodeThai(await file.files[0].arrayBuffer());
    preview();
  } });
  const inSample = el('input', { type: 'checkbox', checked: true });
  const button = el('button', { className: 'btn btn-pink', disabled: true }, 'นำเข้ารายชื่อ');
  const message = el('p', { className: 'message', role: 'status' });
  const output = el('div', { className: 'stack' });
  let rows = [];

  function preview() {
    rows = parseRows(text.value);
    button.disabled = !rows.length;
    message.textContent = '';
    output.replaceChildren(...(rows.length ? [el('p', {}, `อ่านได้ ${rows.length} คน ตรวจให้ถูกก่อนกดนำเข้า`), table(IMPORT_COLUMNS, rows)] : []));
  }

  const onsubmit = (event) => {
    event.preventDefault();
    const students = rows.map(([studentId, name, nickname, email, className]) => (
      { studentId, name, nickname, email, className, password: randomPassword() }));
    busy(button, message, 'กำลังนำเข้า อย่าปิดหน้า...', async () => {
      const { added, updated } = await saveApi('importStudents', { rows: students, inSample: inSample.checked });
      await loadRoster();
      render();
      showImported(students.filter((s) => added.includes(s.studentId)), updated);
    });
  };
  return el('form', { className: 'panel stack', onsubmit },
    el('h3', {}, 'นำเข้ารายชื่อ'),
    el('p', { className: 'muted' }, `เลือกไฟล์ CSV หรือคัดลอกจากตารางมาวาง เรียงคอลัมน์ตามนี้: ${IMPORT_COLUMNS.join(', ')}`),
    file, el('label', {}, 'รายชื่อ', text),
    el('label', {}, inSample, ' นักเรียนใหม่เป็นกลุ่มตัวอย่างของงานวิจัย (เอาออกถ้าเป็นกลุ่มทดลองใช้)'),
    output, button, message);
}

// แสดงรหัสครั้งเดียว ระบบเก็บแบบแปลงแล้ว เปิดดูย้อนหลังไม่ได้
function showImported(students, updated) {
  const summary = `เพิ่มใหม่ ${students.length} คน แก้ข้อมูลเดิม ${updated} คน`;
  const box = el('section', { className: 'panel stack' }, el('h3', {}, 'นำเข้าแล้ว'), el('p', {}, summary));
  if (students.length) {
    const cells = students.map((s) => [s.studentId, s.name, s.email, s.password]);
    const headers = ['รหัสประจำตัว', 'ชื่อ', 'อีเมล', 'รหัสผ่านสำรอง'];
    const copy = el('button', { className: 'btn btn-blue', type: 'button', onclick: async () => {
      await navigator.clipboard.writeText([headers, ...cells].map((c) => c.join('\t')).join('\n'));
      copy.textContent = 'คัดลอกแล้ว';
    } }, 'คัดลอกรหัสทั้งหมด');
    box.append(el('p', { className: 'message' }, 'รหัสผ่านแสดงครั้งเดียว คัดลอกเก็บไว้ก่อนออกจากหน้านี้'), copy, table(headers, cells));
  }
  $('page').firstChild.after(box);
  box.scrollIntoView();
}

// เลข 8 หลัก เด็กพิมพ์ง่าย
function randomPassword() {
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => n % 10).join('');
}

// ไฟล์ CSV จาก Excel ภาษาไทยอาจไม่ใช่ UTF-8
function decodeThai(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-874').decode(buffer);
  }
}

// แยกแถวและช่อง รองรับการวางจากตาราง (แท็บ) และ CSV ที่มีเครื่องหมายคำพูด
function parseRows(text) {
  const separator = text.includes('\t') ? '\t' : ',';
  const rows = [['']];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const row = rows.at(-1);
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) row.push('');
    else if (char === '\n') rows.push(['']);
    else if (char !== '\r') row[row.length - 1] += char;
  }
  return rows
    .map((row) => IMPORT_COLUMNS.map((_, i) => (row[i] || '').trim()))
    .filter((row) => row.some(Boolean) && !row[0].includes('รหัส'));
}
