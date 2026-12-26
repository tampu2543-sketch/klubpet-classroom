// ขั้นภารกิจในหน้าเรียน: ทำและส่งงาน เฉลยไม่ถูกส่งมาที่หน้านี้จนกว่าจะส่งคำตอบแล้ว

const MISSION_NAMES = { choice: 'เลือกตอบ', short: 'ตอบสั้น', image: 'ส่งรูปชิ้นงาน', sb3: 'ส่งไฟล์สแครช .sb3' };
const MAIN_NAMES = { pretest_work: 'ส่งชิ้นงานก่อนเรียน', practice: 'ชิ้นงานฝึกปฏิบัติ', project: 'ส่งโครงงานท้ายหน่วย' };
const MAX_FILE_MB = 10;
const missionTitle = (mission, i, kind) => (mission.main ? `${MAIN_NAMES[kind]} · ไฟล์สแครช .sb3` : `ภารกิจที่ ${i + 1} · ${MISSION_NAMES[mission.type]}`);
const waitsForScore = (topic) => topic.workSent && !topic.graded && topic.kind !== 'pretest_work';

function missionStage(lesson, reload) {
  const footer = el('div', { className: 'panel stack' });

  function drawFooter() {
    const { hasVideo, videoDone, workStars, bonusStars, missions, done, kind, nextId } = lesson;
    const sentWork = missions.some((m) => m.main && m.sent.length);
    footer.replaceChildren(
      hasVideo && videoDone ? el('p', { className: 'got' }, star(), 'ดูวิดีโอครบแล้ว ได้ 10 ดาว') : '',
      workStars !== '' ? el('p', { className: 'got' }, star(), `คุณครูตรวจงานแล้ว ได้ ${workStars} ดาว${bonusStars ? ` และดาวโบนัส ${bonusStars} ดาว` : ''}`)
        : sentWork ? el('p', { className: 'got' }, kind === 'pretest_work' ? 'ส่งงานแล้ว' : 'ส่งงานแล้ว รอตรวจ') : '',
      nextId ? el('div', {}, linkButton('#lesson/' + nextId, 'ไปเรื่องต่อไป'))
        : el('p', {}, !done ? 'ส่งงานที่ต้องทำให้ครบ แล้วเรื่องต่อไปจะเปิด' : kind === 'project' ? 'เรียนครบทุกเรื่องแล้ว' : 'เรื่องต่อไปยังไม่เปิด'));
  }

  function card(mission, i) {
    const box = missionCard(mission, missionTitle(mission, i, lesson.kind), async () => {
      lesson = await reload().catch(() => { throw new Error('ส่งแล้ว แต่ยังแสดงผลไม่ได้ ให้เปิดหน้านี้ใหม่'); });
      const index = lesson.missions.findIndex((m) => m.missionId === mission.missionId);
      if (index < 0) box.remove();
      else box.replaceWith(card(lesson.missions[index], index));
      drawFooter();
    });
    return box;
  }

  drawFooter();
  return el('div', { className: 'stack' },
    lesson.kind === 'worksheet' ? el('section', { className: 'panel' }, el('h3', {}, 'ทำใบงานกระดาษที่คุณครูแจก'), el('p', {}, 'ทำเสร็จแล้วส่งกระดาษให้คุณครู')) : '',
    ...lesson.missions.map(card), footer);
}

function missionCard(mission, title, afterSend) {
  const { sent } = mission;
  const answered = mission.type === 'choice' && sent.length > 0;
  const form = { choice: choiceForm, short: shortForm, image: fileForm, sb3: fileForm }[mission.type](mission);
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn btn-pink', disabled: user.role === 'teacher' }, sent.length ? 'ส่งฉบับใหม่' : mission.type === 'short' || mission.type === 'choice' ? 'ส่งคำตอบ' : 'ส่งงาน');
  let requestId = crypto.randomUUID(); // ส่งของเดิมซ้ำใช้รหัสเดิม หลังบ้านจะไม่บันทึกซ้ำ

  const onsubmit = (event) => {
    event.preventDefault();
    const warn = (e) => e.preventDefault(); // เตือนถ้าปิดหน้าระหว่างส่ง
    busy(button, message, 'กำลังส่ง อย่าปิดหน้า', async () => {
      window.addEventListener('beforeunload', warn);
      form.box.inert = true;
      try {
        const work = await form.read();
        await wait(Math.random() * 3000); // ทั้งห้องกดพร้อมกัน จึงสุ่มเวลาส่ง
        await callApi('submit', { ...work, missionId: mission.missionId, requestId });
      } finally {
        window.removeEventListener('beforeunload', warn);
        form.box.inert = false;
      }
      await afterSend();
    });
  };

  return el('form', { className: 'panel stack', onsubmit, oninput: () => { requestId = crypto.randomUUID(); message.textContent = ''; } },
    el('div', { className: 'row spread' }, el('h3', {}, title), pill(sent.length ? ['ส่งแล้ว', 'p-ok'] : mission.required ? ['ต้องส่ง', 'p-now'] : ['ไม่บังคับ', 'p-todo'])),
    el('p', { className: 'summary-text' }, mission.prompt),
    sent.length && !answered ? el('ul', { className: 'versions' }, ...sent.map((s) => el('li', {}, `ฉบับที่ ${s.version}: ${s.fileName || s.text}`))) : '',
    form.box,
    answered ? '' : el('div', { className: 'row' }, button, user.role === 'teacher' ? el('small', {}, 'ครูดูตัวอย่าง จึงส่งไม่ได้') : ''),
    message);
}

function choiceForm({ missionId, questions, sent }) {
  const sets = questions.map((q, n) => questionField(q, n, `${missionId}-${n}`, sent.length > 0));
  return { box: el('div', { className: 'stack' }, ...sets), read: () => {
    const picked = sets.map(readAnswer);
    if (picked.includes(null)) throw new Error('ยังตอบไม่ครบทุกข้อ');
    return { answers: Object.fromEntries(picked.map((answer, i) => [questions[i].questionId, answer])) };
  } };
}

// ข้อสอบหนึ่งข้อ ใช้ทั้งภารกิจและแบบทดสอบ answered คือส่งแล้ว จึงแสดงถูกหรือยังไม่ถูก
function questionField(q, n, name, answered = false) {
  const text = el('input', { maxLength: 200, value: q.text || '', autocomplete: 'off' });
  text.setAttribute('aria-label', `คำตอบข้อ ${n + 1}`);
  return el('fieldset', { disabled: answered }, el('legend', {}, `${n + 1}. ${q.question}`),
    ...(q.type === 'short' ? [text] : q.options.map((option, i) => el('label', { className: 'option' }, el('input', { type: 'radio', name, value: i, checked: q.chosen === i }), option))),
    answered ? el('p', { className: q.correct ? 'right' : 'wrong' }, q.correct ? '✓ ถูก' : '✗ ยังไม่ถูก') : '',
    q.key ? el('p', {}, 'เฉลย: ' + q.key) : '');
}

// ยังไม่ได้ตอบคืน null
function readAnswer(set) {
  const text = set.querySelector('input:not([type=radio])');
  if (text) return text.value.trim() || null;
  const picked = set.querySelector('input:checked');
  return picked ? Number(picked.value) : null;
}

function shortForm() {
  const text = el('textarea', { rows: 3, maxLength: 2000 });
  text.setAttribute('aria-label', 'คำตอบ');
  return { box: el('div', {}, text), read: () => {
    if (!text.value.trim()) throw new Error('พิมพ์คำตอบก่อน');
    return { text: text.value };
  } };
}

// ไม่กรองชนิด .sb3 ในช่องเลือกไฟล์ เพราะมือถือบางรุ่นไม่รู้จักนามสกุลนี้และจะเลือกไฟล์ไม่ได้
function fileForm({ type }) {
  const input = el('input', { type: 'file', accept: type === 'image' ? 'image/*' : '' });
  input.setAttribute('aria-label', type === 'image' ? 'เลือกรูป' : 'เลือกไฟล์ .sb3');
  return { box: el('div', {}, input), read: async () => {
    const file = input.files[0];
    if (!file) throw new Error('เลือกไฟล์ก่อน');
    if (type === 'image') {
      const picture = await shrinkImage(file).catch(() => { throw new Error('เปิดไฟล์นี้ไม่ได้ ต้องเป็นรูปภาพ'); });
      return { fileName: file.name, file: picture.split(',')[1] };
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`ไฟล์ใหญ่เกิน ${MAX_FILE_MB} MB`);
    const content = await readBase64(file);
    if (!/\.sb3$/i.test(file.name) || !content.startsWith('UEsDB')) throw new Error('ต้องเป็นไฟล์ .sb3 จากโปรแกรม Scratch');
    return { fileName: file.name, file: content };
  } };
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1] || '');
    reader.onerror = () => reject(new Error('อ่านไฟล์นี้ไม่ได้ ลองเลือกใหม่'));
    reader.readAsDataURL(file);
  });
}
