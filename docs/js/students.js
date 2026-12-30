// หน้าครู: สร้าง แก้ และซ่อนห้อง นำเข้าและแก้รายชื่อ และตั้งรหัสผ่านสำรองใหม่

const IMPORT_COLUMNS = ['รหัสประจำตัว', 'ชื่อ', 'ชื่อเล่น', 'อีเมล', 'ชั้น/ห้อง', 'รหัสผ่าน'];
const SAMPLE_LABEL = ' นักเรียนใหม่เป็นกลุ่มตัวอย่างของงานวิจัย (เอาออกถ้าเป็นกลุ่มทดลองใช้)';

let studentTab = 0;
let newAccounts = []; // รหัสผ่านที่เพิ่งตั้งหรือรีเซ็ต สะสมไว้จนกว่าจะออกจากหน้านี้ แล้วคัดลอกพร้อมกันได้
let accountsCopied = true;
let importDraft = { text: '', inSample: true }; // รายชื่อที่วางค้างไว้ เพิ่มทีละคนก่อนแล้วยังอยู่
let rosterNote = ''; // บอกว่าเพิ่งบันทึกอะไรไป แสดงครั้งเดียวหลังวาดหน้าใหม่

function forgetStudentsPage() {
  newAccounts = [];
  accountsCopied = true;
  importDraft = { text: '', inSample: true };
  rosterNote = '';
}

// ตั้งรหัสให้คนเดิมซ้ำ เหลือเฉพาะรหัสล่าสุดที่ใช้ได้จริง
function keepPasswords(rows) {
  if (!rows.length) return;
  newAccounts = [...newAccounts.filter(([username]) => !rows.some((row) => row[0] === username)), ...rows];
  accountsCopied = false;
}

function studentsPage() {
  const note = rosterNote;
  rosterNote = '';
  const hasRoom = roster.classes.length > 0;
  const accounts = el('div', { hidden: true });
  const showAccounts = () => { accounts.hidden = !newAccounts.length; accounts.replaceChildren(accountBox()); };
  showAccounts();
  const tabs = [studentList(showAccounts), el('div', { className: 'stack' }, importForm(), addForm()), el('div', { className: 'stack' }, ...roomForms())];
  // สร้างครบทุกแท็บแล้วซ่อน สลับแท็บแล้วข้อมูลที่พิมพ์ค้างยังอยู่
  const open = (tab) => { studentTab = tab; tabs.forEach((box, i) => { box.hidden = i !== tab; }); };
  open(hasRoom ? studentTab : 2);
  const names = [`รายชื่อ (${classStudents().length})`, 'เพิ่มนักเรียน', 'ห้องเรียน'].map((text, i) => [i, text]);
  leavePage = forgetStudentsPage;
  const page = el('div', { className: 'stack', oninput: (event) => event.target.form?.classList.add('typed') },
    hasRoom ? choiceButtons(names, studentTab, open) : el('p', { className: 'panel' }, 'เริ่มจากสร้างห้องก่อน แล้วจึงเพิ่มนักเรียน'),
    note ? el('p', { role: 'status' }, note) : '', accounts, ...tabs);
  unsaved = () => {
    const typed = !!page.querySelector('form.typed');
    return accountsCopied ? typed : `รหัสผ่านใหม่ ${newAccounts.length} คนยังไม่ได้คัดลอก ออกแล้วเปิดดูอีกไม่ได้${typed ? '\nและมีข้อมูลที่พิมพ์ไว้แต่ยังไม่ได้บันทึก' : ''}`;
  };
  return page;
}

// บันทึกแล้ววาดหน้าใหม่จากรายชื่อที่หลังบ้านส่งกลับมา note คือข้อความที่บอกว่าบันทึกอะไรไป
async function saveRoster(action, data, note) {
  const reply = await saveApi(action, data);
  setRoster(reply.roster);
  if (reply.classId) ({ classId } = reply);
  rosterNote = savedNote(note(reply));
  if (location.hash !== '#students') { // ครูไปหน้าอื่นแล้วระหว่างรอ กลับมาจะเห็นข้อความและรหัสผ่านใหม่
    if (user && !accountsCopied) alert('เพิ่มนักเรียนแล้ว เปิดเมนู "นักเรียนและห้อง" เพื่อคัดลอกรหัสผ่านใหม่ก่อนออกจากระบบ');
    return;
  }
  leavePage = () => {}; // วาดหน้าเดิมใหม่ รหัสผ่านที่ยังไม่ได้คัดลอกต้องอยู่ต่อ
  render();
  scrollTo(0, 0);
}

function studentList(showAccounts) {
  const students = classStudents();
  if (!students.length) return el('p', { className: 'panel' }, 'ห้องนี้ยังไม่มีนักเรียน กดแท็บ "เพิ่มนักเรียน" ด้านบน');
  const formRow = el('tr', {}, el('td', { colSpan: 5, className: 'form-cell' }));
  // เปิดฟอร์มใต้แถวของคนนั้น ไม่ต้องเลื่อนหา
  const open = (event, form) => {
    formRow.firstChild.replaceChildren(form);
    event.target.closest('tr').after(formRow);
    form.querySelector('input').focus();
  };
  const close = () => formRow.remove();
  const view = table(['เลขที่', 'ชื่อผู้ใช้', 'ชื่อ', 'กลุ่มตัวอย่าง', ''], students.map((s, i) => [String(i + 1), s.username,
    el('div', { className: 'person' }, s.name, el('small', {}, [s.nickname, s.email].filter(Boolean).join(' · '))), s.inSample ? 'ใช่' : 'ไม่ใช่',
    el('div', { className: 'actions' },
      el('button', { className: 'btn', type: 'button', onclick: (e) => open(e, passwordForm(s, close, showAccounts)) }, s.hasPassword ? 'รีเซ็ตรหัส' : 'ตั้งรหัส'),
      el('button', { className: 'btn', type: 'button', onclick: (e) => open(e, studentForm(s, close)) }, 'แก้ไข'))]));
  view.classList.add('people');
  return el('div', { className: 'stack' }, rowFilter('students', view, students, [['ทุกคน', () => true], ['ยังไม่มีรหัสผ่าน', (s) => !s.hasPassword]]), view, rosterDownload(students));
}

function rosterDownload(students) {
  const room = roster.classes.find((c) => c.classId === classId).name;
  return el('div', { className: 'panel row spread' }, el('small', {}, 'ไฟล์รายชื่อมีชื่อเด็กแต่ไม่มีรหัสผ่าน เก็บไว้กับครูเท่านั้น'),
    el('button', { className: 'btn btn-blue', type: 'button', onclick: () => saveFile(toXlsx([rosterTable(students, room)], room), `รายชื่อนักเรียน ${room}.xlsx`) }, 'ดาวน์โหลดรายชื่อ (Excel)'));
}

// ไม่ใส่รหัสวิจัย ไฟล์นี้จะได้ใช้จับคู่ชื่อเด็กกับไฟล์วิจัยไม่ได้
function rosterTable(students, room) {
  return { name: 'รายชื่อนักเรียน', header: ['เลขที่', 'รหัสประจำตัว', 'ชื่อผู้ใช้', 'ชื่อ', 'ชื่อเล่น', 'กลุ่มตัวอย่าง', 'ห้อง', 'อีเมล'],
    rows: students.map((s, i) => [i + 1, s.studentId, s.username, s.name, s.nickname, s.inSample ? 1 : 0, room, s.email]) };
}

function studentForm(student, close) {
  const room = roster.classes.find((c) => c.classId === classId);
  const name = el('input', { value: student.name, required: true, maxLength: 100 });
  const nickname = el('input', { value: student.nickname, maxLength: 100 });
  const email = el('input', { value: student.email, type: 'email', maxLength: 100 });
  const inSample = el('input', { type: 'checkbox', checked: student.inSample });
  const message = el('p', { className: 'message', role: 'status' });
  const save = el('button', { className: 'btn btn-pink' }, 'บันทึก');
  const leave = el('button', { className: 'btn', type: 'button', onclick: () => {
    if (!confirm(`นำ ${student.name} ออกจากห้อง ${room.name} ไหม\n\nบัญชี งาน และคะแนนยังเก็บไว้ แต่จะไม่อยู่ในหน้าห้องนี้และไฟล์ส่งออกของห้องนี้ ถ้าจะให้กลับมา ให้นำเข้ารหัสประจำตัวเดิมอีกครั้ง`)) return;
    busy(leave, message, 'กำลังนำออก...', async () => { await saveRoster('leaveClass', { studentId: student.studentId, classId }, () => `นำ ${student.name} ออกจากห้องแล้ว`); });
  } }, 'นำออกจากห้องนี้');
  const onsubmit = (event) => {
    event.preventDefault();
    busy(save, message, 'กำลังบันทึก...', async () => {
      await saveRoster('saveStudent', { studentId: student.studentId, name: name.value, nickname: nickname.value, email: email.value, inSample: inSample.checked }, () => `บันทึกข้อมูลของ ${name.value} แล้ว`);
    });
  };
  return el('form', { className: 'stack', onsubmit }, el('h3', {}, `แก้ไขข้อมูล: รหัส ${student.studentId}`),
    el('div', { className: 'row' }, el('label', {}, 'ชื่อ', name), el('label', {}, 'ชื่อเล่น', nickname), el('label', {}, 'อีเมล', email)),
    el('small', {}, 'เว้นช่องอีเมลว่างได้ ถ้าเด็กยังไม่มีอีเมล'),
    el('label', {}, inSample, ' เป็นกลุ่มตัวอย่างของงานวิจัย'),
    el('div', { className: 'row spread' }, el('div', { className: 'row' }, save, el('button', { className: 'btn', type: 'button', onclick: close }, 'ยกเลิก')), leave), message);
}

function passwordForm(student, close, showAccounts) {
  const password = el('input', { value: randomPassword(), required: true, minLength: 6, maxLength: 50, autocomplete: 'off' });
  const message = el('p', { className: 'message', role: 'status' });
  const save = el('button', { className: 'btn btn-pink' }, 'ใช้รหัสนี้');
  const cancel = el('button', { className: 'btn', type: 'button', onclick: close }, 'ยกเลิก');
  const onsubmit = (event) => {
    event.preventDefault();
    busy(save, message, 'กำลังบันทึก...', async () => {
      await saveApi('resetPassword', { studentId: student.studentId, password: password.value });
      student.hasPassword = true;
      keepPasswords([[student.username, student.name, password.value]]);
      showAccounts();
      password.readOnly = true;
      save.hidden = true;
      cancel.textContent = 'ปิด';
      return savedNote('ใช้รหัสนี้ได้แล้ว รหัสอยู่ในกล่องด้านบนจนกว่าจะออกจากหน้านี้');
    });
  };
  return el('form', { className: 'stack', onsubmit, oninput: (event) => event.stopPropagation() }, el('h3', {}, `รหัสผ่านใหม่ของ ${student.name} (${student.username})`),
    el('div', { className: 'row' }, el('label', {}, 'ใช้รหัสที่เว็บสุ่มให้ หรือพิมพ์เอง 6 ตัวขึ้นไป', password), save, cancel), message);
}

function roomForms() {
  const room = roster.classes.find((c) => c.classId === classId);
  return [...(room ? [classForm(room)] : []), classForm(), ...(roster.hiddenClasses.length ? [hiddenClasses()] : [])];
}

function hiddenClasses() {
  const message = el('p', { className: 'message', role: 'status' });
  return el('section', { className: 'panel stack' }, el('h3', {}, 'ห้องที่ซ่อนอยู่'), ...roster.hiddenClasses.map((room) => {
    const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังบันทึก...', async () => { await saveRoster('saveClass', { ...room, active: true }, () => `แสดงห้อง ${room.name} แล้ว`); }) }, 'แสดงห้อง');
    return el('div', { className: 'row spread' }, `${room.name} · ${room.subject}`, button);
  }), message);
}

// ไม่ส่ง room มาคือสร้างห้องใหม่
function classForm(room) {
  const name = el('input', { required: true, maxLength: 40, placeholder: 'ป.4/1', value: room?.name || '' });
  const subject = el('input', { required: true, maxLength: 40, value: room?.subject || 'วิทยาการคำนวณ' });
  const title = room ? `แก้ไขห้อง ${room.name}` : 'สร้างห้อง';
  const button = el('button', { className: 'btn btn-blue' }, room ? 'บันทึกห้อง' : 'สร้างห้อง');
  const hide = el('button', { className: 'btn', type: 'button', onclick: () => {
    if (!confirm(`ซ่อนห้อง ${room.name} ไหม\n\nห้องจะหายจากรายการ แต่ข้อมูลยังอยู่ครบ กด "แสดงห้อง" ให้กลับมาได้\nนักเรียนในห้องยังเข้าระบบได้ และข้อมูลยังอยู่ในไฟล์ส่งออกแบบ "ทุกห้อง"`)) return;
    busy(hide, message, 'กำลังซ่อน...', async () => { await saveRoster('saveClass', { ...room, active: false }, () => `ซ่อนห้อง ${room.name} แล้ว`); });
  } }, 'ซ่อนห้องนี้');
  const message = el('p', { className: 'message', role: 'status' });
  const onsubmit = (event) => {
    event.preventDefault();
    busy(button, message, 'กำลังบันทึก...', async () => {
      const values = { name: name.value, subject: subject.value };
      if (room) await saveRoster('saveClass', { ...room, ...values }, () => 'บันทึกห้องแล้ว');
      else {
        studentTab = 1; // ห้องใหม่ยังว่าง ขั้นต่อไปคือเพิ่มนักเรียน
        await saveRoster('createClass', values, () => `สร้างห้อง ${name.value} แล้ว เพิ่มนักเรียนต่อได้เลย`);
      }
    });
  };
  return el('form', { className: 'panel stack', onsubmit }, el('h3', {}, title),
    el('div', { className: 'row' }, el('label', {}, 'ชื่อห้อง', name), el('label', {}, 'วิชา', subject), button, room ? hide : ''), message);
}

// เพิ่มทีละคนเข้าห้องที่เลือกอยู่ ใช้ทางเดียวกับการนำเข้าทั้งห้อง
function addForm() {
  const room = roster.classes.find((c) => c.classId === classId);
  if (!room) return '';
  const studentId = el('input', { required: true, maxLength: 20, inputMode: 'numeric', pattern: '[0-9]+', title: 'ใส่เฉพาะตัวเลข ไม่ต้องใส่ S', placeholder: 'เช่น 12345' });
  const name = el('input', { required: true, maxLength: 100 });
  const nickname = el('input', { maxLength: 100 });
  const email = el('input', { type: 'email', maxLength: 100, placeholder: 'ถ้ายังไม่มี ไม่ต้องใส่' });
  const password = el('input', { minLength: 6, maxLength: 50, autocomplete: 'off', placeholder: '6 ตัวขึ้นไป' });
  const inSample = el('input', { type: 'checkbox', checked: true });
  const button = el('button', { className: 'btn btn-pink' }, 'เพิ่มนักเรียน');
  const message = el('p', { className: 'message', role: 'status' });
  const onsubmit = (event) => {
    event.preventDefault();
    const old = roster.students.find((s) => s.studentId === studentId.value);
    if (old && !confirm(`รหัส ${old.studentId} มีในระบบแล้ว คือ ${old.name}\n\nกดตกลงเพื่อใส่เข้าห้อง ${room.name} และใช้ชื่อกับชื่อเล่นที่กรอกใหม่ ส่วนรหัสผ่านยังเป็นรหัสเดิม`)) return;
    busy(button, message, 'กำลังเพิ่ม...', () => addStudents([{ studentId: studentId.value, name: name.value, nickname: nickname.value,
      email: email.value, className: room.name, password: password.value || randomPassword() }], inSample.checked));
  };
  return el('form', { className: 'panel stack', onsubmit }, el('h3', {}, `เพิ่มนักเรียนทีละคน: ห้อง ${room.name}`),
    el('p', { className: 'muted' }, 'เด็กเข้าเว็บด้วยชื่อผู้ใช้ S ตามด้วยรหัสประจำตัว ถ้าไม่ใส่รหัสผ่าน เว็บจะสุ่มให้'),
    el('div', { className: 'row' }, el('label', {}, 'รหัสประจำตัว (ต้องใส่)', studentId), el('label', {}, 'ชื่อ-นามสกุล (ต้องใส่)', name), el('label', {}, 'ชื่อเล่น (เว้นว่างได้)', nickname),
      el('label', {}, 'รหัสผ่าน (เว้นว่างได้)', password), el('label', {}, 'อีเมล (เว้นว่างได้)', email)),
    el('label', {}, inSample, SAMPLE_LABEL), el('div', {}, button), message);
}

async function addStudents(students, inSample, onSaved = () => {}) {
  await saveRoster('importStudents', { rows: students, inSample }, ({ added, updated }) => {
    onSaved();
    const fresh = students.filter((s) => added.includes(s.studentId));
    keepPasswords(fresh.map((s) => [roster.students.find((r) => r.studentId === s.studentId).username, s.name, s.password]));
    return `เพิ่มใหม่ ${fresh.length} คน แก้ข้อมูลเดิม ${updated} คน`;
  });
}

function importForm() {
  const text = el('textarea', { rows: 4, value: importDraft.text, placeholder: IMPORT_COLUMNS.join(', '), oninput: preview });
  const file = el('input', { type: 'file', accept: '.csv,.txt', onchange: async () => {
    if (!file.files[0]) return;
    const buffer = await file.files[0].arrayBuffer();
    if (isTextFile(buffer)) {
      text.value = decodeThai(buffer);
      preview();
      return;
    }
    file.value = '';
    if (!text.value) file.form.classList.remove('typed');
    say(message, 'bad', 'ไฟล์นี้อ่านไม่ได้ ใช้ไฟล์ CSV หรือเปิดไฟล์แล้วคัดลอกจากตารางมาวางในช่องรายชื่อ');
  } });
  const inSample = el('input', { type: 'checkbox', checked: importDraft.inSample, onchange: () => { importDraft.inSample = inSample.checked; } });
  const button = el('button', { className: 'btn btn-pink', disabled: true }, 'นำเข้ารายชื่อ');
  const message = el('p', { className: 'message', role: 'status' });
  const output = el('div', { className: 'stack' });
  let rows = [];

  function preview() {
    importDraft.text = text.value;
    rows = parseRows(text.value);
    button.disabled = !rows.length;
    message.textContent = '';
    output.replaceChildren(...(rows.length ? [el('p', {}, `อ่านได้ ${rows.length} คน ตรวจให้ถูกก่อนกดนำเข้า`), table(IMPORT_COLUMNS, rows.map((row) => [...row.slice(0, -1), passwordNote(row)]))] : []));
  }

  const onsubmit = (event) => {
    event.preventDefault();
    const students = rows.map(([studentId, name, nickname, email, className, password]) => (
      { studentId, name, nickname, email, className, password: (!isKnown(studentId) && password) || randomPassword() }));
    busy(button, message, 'กำลังนำเข้า อย่าปิดหน้า...', () => addStudents(students, inSample.checked, () => { importDraft = { text: '', inSample: true }; }));
  };
  preview();
  return el('form', { className: 'panel stack' + (importDraft.text ? ' typed' : ''), onsubmit },
    el('h3', {}, 'นำเข้ารายชื่อทั้งห้อง'),
    el('p', { className: 'muted' }, `เลือกไฟล์ CSV หรือคัดลอกจากตารางมาวาง เรียงคอลัมน์ตามนี้: ${IMPORT_COLUMNS.join(', ')}`),
    el('details', {}, el('summary', {}, 'วิธีกรอกแต่ละช่อง'), el('ul', { className: 'rule rules' }, ...['กรอกหนึ่งคนต่อหนึ่งแถว เด็กเข้าเว็บด้วยชื่อผู้ใช้ S ตามด้วยรหัสประจำตัว', 'ช่องชั้น/ห้องต้องตรงกับชื่อห้องในเว็บ', 'ช่องชื่อเล่นและอีเมลเว้นว่างได้',
      'รหัสผ่านต้องยาว 6 ตัวขึ้นไป เว้นว่างไว้เว็บจะสุ่มให้', 'รหัสที่ขึ้นต้นด้วย 0 โปรแกรมตารางอาจตัด 0 ทิ้ง ดูตารางตรวจทานก่อนกดนำเข้า', 'ไฟล์ที่มีรหัสผ่าน เก็บไว้ในที่ที่ครูเปิดได้คนเดียว'].map((text) => el('li', {}, text)))),
    el('div', { className: 'row who' }, file, el('button', { className: 'btn btn-blue', type: 'button', onclick: () => saveCsv({ header: IMPORT_COLUMNS, rows: [] }, 'ไฟล์รายชื่อนักเรียน') }, 'ดาวน์โหลดไฟล์ตัวอย่าง')), el('label', {}, 'รายชื่อ', text),
    el('label', {}, inSample, SAMPLE_LABEL),
    output, button, message);
}

const isKnown = (studentId) => roster.students.some((s) => s.studentId === studentId);

// รหัสของคนที่มีในระบบแล้วไม่เปลี่ยนจากการนำเข้า ต้องใช้ปุ่มรีเซ็ตรหัส
function passwordNote([studentId, , , , , password]) {
  return isKnown(studentId) ? 'ใช้รหัสเดิม' : password || 'เว็บสุ่มให้';
}

// แสดงรหัสครั้งเดียว ระบบเก็บแบบแปลงแล้ว เปิดดูย้อนหลังไม่ได้
function accountBox() {
  const headers = ['ชื่อผู้ใช้', 'ชื่อ', 'รหัสผ่าน'];
  const message = el('p', { className: 'message', role: 'status' });
  const copy = el('button', { className: 'btn btn-blue', type: 'button', onclick: () => busy(copy, message, '', async () => {
    try {
      await navigator.clipboard.writeText([headers, ...newAccounts].map((c) => c.join('\t')).join('\n'));
    } catch {
      throw new Error('คัดลอกเองไม่ได้ ลากเลือกตารางข้างล่างแล้วกด Ctrl+C');
    }
    accountsCopied = true;
    return savedNote('คัดลอกแล้ว วางใน Excel หรือ Word ได้เลย');
  }) }, `คัดลอกรหัสทั้งหมด (${newAccounts.length} คน)`);
  return el('section', { className: 'panel stack' }, el('h3', {}, 'รหัสผ่านที่เพิ่งตั้ง'),
    el('p', { className: 'message' }, 'รหัสผ่านแสดงครั้งเดียว คัดลอกเก็บไว้ก่อนออกจากหน้านี้'), el('div', {}, copy), message, table(headers, newAccounts));
}

// เลข 8 หลัก เด็กพิมพ์ง่าย
function randomPassword() {
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => n % 10).join('');
}

// ไฟล์ Excel และรูปภาพมีรหัสควบคุมที่ไฟล์ข้อความไม่มี ดูจากเนื้อไฟล์เพราะนามสกุลเปลี่ยนเองได้
const isTextFile = (buffer) => !new Uint8Array(buffer).some((byte) => byte < 9 || (byte > 13 && byte < 32));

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
