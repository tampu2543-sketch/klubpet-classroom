// ขั้นภารกิจในหน้าเรียน: ทำและส่งงาน เฉลยไม่ถูกส่งมาที่หน้านี้จนกว่าจะส่งคำตอบแล้ว

const MISSION_NAMES = { choice: 'เลือกตอบ', short: 'ตอบสั้น', image: 'ส่งรูปชิ้นงาน', sb3: 'ส่งไฟล์สแครช .sb3' };
const MAIN_NAMES = { pretest_work: 'ส่งชิ้นงานก่อนเรียน', practice: 'ชิ้นงานฝึกปฏิบัติ', project: 'ส่งโครงงานท้ายหน่วย' };
const MAX_FILE_MB = 10;
const missionTitle = (mission, i, kind) => (mission.main ? `${MAIN_NAMES[kind]} · ไฟล์สแครช .sb3` : `ภารกิจที่ ${i + 1} · ${MISSION_NAMES[mission.type]}`);
const waitsForScore = (topic) => topic.workSent && !topic.graded && topic.kind !== 'pretest_work';

// คำตอบที่ยังไม่ส่งเก็บไว้ในเครื่องแยกตามนักเรียน รีเฟรชหรือเน็ตหลุดแล้วยังอยู่
// times คือจำนวนครั้งที่ส่งแล้ว ถ้าเพิ่มขึ้นแปลว่าของค้างถูกส่งไปแล้ว จึงไม่นำกลับมาใช้
function draftOf(id, times) {
  const key = `draft_${ENV}_${user.studentId}_${id}`;
  const saved = JSON.parse(localStorage.getItem(key) || 'null');
  return {
    saved: saved?.times === times ? saved : null,
    save(requestId, value) { if (user?.role === 'student') localStorage.setItem(key, JSON.stringify({ times, requestId, value })); },
    clear: () => localStorage.removeItem(key),
  };
}

// ส่งไม่ถึงเพราะเน็ต บอกให้รู้ว่าของที่ทำไว้ไม่หาย
const sendWork = (action, data, kept) => callApi(action, data).catch((err) => {
  if (err.retry) err.message = `ยังส่งไม่ได้ แต่${kept}ยังอยู่\nตรวจอินเทอร์เน็ต แล้วกดส่งอีกครั้ง`;
  throw err;
});

function missionStage(lesson, onLatest) {
  const footer = el('div', { className: 'panel stack', tabIndex: -1 });

  function drawFooter() {
    const { hasVideo, videoDone, workStars, bonusStars, missions, done, kind, nextId } = lesson;
    const sentWork = missions.some((m) => m.main && m.sent.length);
    const left = missions.filter((m) => m.required && !m.sent.length).length;
    footer.replaceChildren(
      done ? el('h3', {}, 'เก่งมาก เรียนเรื่องนี้จบแล้ว') : '',
      hasVideo && videoDone ? el('p', { className: 'got' }, star(), 'ดูวิดีโอครบแล้ว ได้ 10 ดาว') : '',
      workStars !== '' ? el('p', { className: 'got' }, star(), `คุณครูตรวจงานแล้ว ได้ ${workStars} ดาว${bonusStars ? ` และดาวโบนัส ${bonusStars} ดาว` : ''}`)
        : sentWork ? el('p', { className: 'got' }, kind === 'pretest_work' ? 'ส่งงานแล้ว' : 'ส่งงานแล้ว รอตรวจ') : '',
      nextId ? el('div', {}, linkButton('#lesson/' + nextId, 'ไปเรื่องต่อไป'))
        : el('p', {}, left ? `เหลืองานที่ต้องส่งอีก ${left} ชิ้น ส่งครบแล้วเรื่องต่อไปจะเปิด` : kind === 'project' ? 'เรียนครบทุกเรื่องแล้ว' : 'เรื่องต่อไปยังไม่เปิด'),
      done && !nextId ? el('div', {}, linkButton('#lessons', 'กลับไปรายการเรื่อง', '')) : '');
  }

  function card(mission, i, justSent = false) {
    const box = missionCard(mission, missionTitle(mission, i, lesson.kind), justSent, (latest) => {
      const finished = latest.done && !lesson.done;
      lesson = latest;
      onLatest(latest);
      const index = lesson.missions.findIndex((m) => m.missionId === mission.missionId);
      const next = index < 0 ? footer : card(lesson.missions[index], index, true);
      if (index < 0) box.remove();
      else box.replaceWith(next);
      drawFooter();
      if (finished) footer.prepend(cheer());
      const show = finished && mission.type !== 'choice' ? footer : next; // เลือกตอบให้เห็นผลรายข้อก่อน
      show.focus({ preventScroll: true });
      show.scrollIntoView({ block: show === footer ? 'center' : 'start' });
    });
    return box;
  }

  drawFooter();
  const stage = el('div', { className: 'stack' },
    lesson.kind === 'worksheet' ? el('section', { className: 'panel' }, el('h3', {}, 'ทำใบงานกระดาษที่คุณครูแจก'), el('p', {}, 'ทำเสร็จแล้วส่งกระดาษให้คุณครู')) : '',
    ...lesson.missions.map((mission, i) => card(mission, i)), footer);
  if (user.role === 'student') unsaved = () => stage.querySelector('[data-unsent]')?.dataset.unsent || false; // ถามก่อนออก ถ้าไฟล์ยังไม่ถึงคุณครู
  return stage;
}

const sendLabel = ({ type, sent }) => (sent.length ? 'ส่งฉบับใหม่' : type === 'short' || type === 'choice' ? 'ส่งคำตอบ' : 'ส่งงาน');

function missionCard(mission, title, justSent, afterSend) {
  const { sent } = mission;
  const answered = mission.type === 'choice' && sent.length > 0;
  const draft = draftOf(mission.missionId, sent.length);
  const form = { choice: choiceForm, short: shortForm, image: fileForm, sb3: fileForm }[mission.type](mission, draft.saved?.value);
  const message = el('p', { className: 'message', role: 'status' });
  if (justSent) say(message, 'ok', 'เยี่ยมมาก ส่งถึงคุณครูแล้ว');
  const button = el('button', { className: sent.length ? 'btn' : 'btn btn-pink', disabled: user.role === 'teacher' }, sendLabel(mission));
  let requestId = draft.saved?.requestId || crypto.randomUUID(); // ส่งของเดิมซ้ำใช้รหัสเดิม หลังบ้านจะไม่บันทึกซ้ำ

  const onsubmit = (event) => {
    event.preventDefault();
    const { currentTarget: card } = event;
    const before = card.dataset.unsent;
    busy(button, message, 'กำลังส่ง อย่าปิดหน้า', async () => {
      card.dataset.unsent = 'กำลังส่งงานอยู่ ยังไม่ถึงคุณครู';
      form.box.inert = true;
      let latest;
      try {
        const work = await form.read();
        message.scrollIntoView({ block: 'nearest' }); // จอมือถือต้องเห็นว่ากำลังส่งหรือส่งไม่ได้
        await wait(Math.random() * 1000); // ทั้งห้องกดพร้อมกัน จึงสุ่มเวลาส่ง
        latest = await sendWork('submit', { ...work, missionId: mission.missionId, requestId }, work.file ? 'ไฟล์' : 'คำตอบ');
      } finally {
        if (before) card.dataset.unsent = before;
        else delete card.dataset.unsent;
        form.box.inert = false;
      }
      draft.clear();
      afterSend(latest);
    });
  };
  const oninput = () => {
    requestId = crypto.randomUUID();
    message.textContent = '';
    if (form.value) draft.save(requestId, form.value());
  };
  const work = answered ? [form.box] : [form.box, mission.type === 'choice' ? el('p', {}, 'ส่งได้ครั้งเดียว ตรวจคำตอบก่อนกดส่ง') : '',
    el('div', { className: 'row' }, button, user.role === 'teacher' ? el('small', {}, 'ครูดูตัวอย่าง จึงส่งไม่ได้') : '')];

  return el('form', { className: 'panel stack', tabIndex: -1, onsubmit, oninput },
    el('div', { className: 'row spread' }, el('h3', {}, title), pill(sent.length ? ['ส่งแล้ว', 'p-ok'] : mission.required ? ['ต้องส่ง', 'p-now'] : ['ไม่บังคับ', 'p-todo'])),
    el('p', { className: 'summary-text' }, mission.prompt),
    sent.length && !answered ? el('ul', { className: 'versions' }, ...sent.map((s) => el('li', {}, `ฉบับที่ ${s.version}: ${s.fileName || s.text}`))) : '',
    ...(sent.length && !answered ? [el('details', { open: !!draft.saved }, el('summary', {}, 'อยากแก้แล้วส่งใหม่'), el('div', { className: 'stack' }, ...work))] : work),
    message);
}

function choiceForm({ missionId, questions, sent }, saved) {
  const sets = questions.map((q, n) => questionField(withAnswer(q, saved), n, `${missionId}-${n}`, sent.length > 0));
  const value = () => readAnswers(questions, sets);
  return { box: el('div', { className: 'stack' }, ...sets), value, read: () => {
    const blank = markBlank(sets);
    if (blank.length) throw new Error('ยังไม่ได้ตอบข้อ ' + blank.join(', '));
    return { answers: value() };
  } };
}

const withAnswer = (q, saved) => ({ ...q, ...(q.type === 'short' ? { text: saved?.[q.questionId] } : saved && { chosen: saved[q.questionId] }) });
const readAnswers = (questions, sets) => Object.fromEntries(questions.map((q, i) => [q.questionId, readAnswer(sets[i])]));

// ทำเครื่องหมายข้อที่ยังไม่ได้ตอบ พาไปข้อแรก และคืนเลขข้อ
function markBlank(sets) {
  sets.forEach((set) => set.classList.toggle('blank', readAnswer(set) === null));
  const blank = sets.filter((set) => set.classList.contains('blank'));
  blank[0]?.scrollIntoView({ block: 'center' });
  return blank.map((set) => sets.indexOf(set) + 1);
}

// ข้อสอบหนึ่งข้อ ใช้ทั้งภารกิจและแบบทดสอบ answered คือส่งแล้ว จึงแสดงถูกหรือยังไม่ถูก
function questionField(q, n, name, answered = false) {
  const text = el('input', { maxLength: 200, value: q.text || '', autocomplete: 'off' });
  text.setAttribute('aria-label', `คำตอบข้อ ${n + 1}`);
  const onkeydown = (event) => { if (event.key === 'Enter') event.preventDefault(); }; // กด Enter หลังพิมพ์ต้องไม่ส่งคำตอบทั้งชุด
  return el('fieldset', { disabled: answered, onkeydown, oninput: (event) => event.currentTarget.classList.remove('blank') }, el('legend', {}, `${n + 1}. ${q.question}`),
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

function shortForm(mission, saved = '') {
  const text = el('textarea', { rows: 3, maxLength: 2000, value: saved });
  text.setAttribute('aria-label', 'คำตอบ');
  return { box: el('div', {}, text), value: () => text.value, read: () => {
    if (!text.value.trim()) throw new Error('พิมพ์คำตอบก่อน');
    return { text: text.value };
  } };
}

// ไม่กรองชนิด .sb3 ในช่องเลือกไฟล์ เพราะมือถือบางรุ่นไม่รู้จักนามสกุลนี้และจะเลือกไฟล์ไม่ได้
function fileForm(mission) {
  const image = mission.type === 'image';
  let work = null; // ไฟล์ที่ตรวจแล้ว ตรวจตั้งแต่ตอนเลือก จะได้รู้ทันทีว่าเลือกผิด
  const text = el('span', {}, image ? 'ถ่ายรูปหรือเลือกรูป' : 'เลือกไฟล์ .sb3');
  const note = el('p', { className: 'message', role: 'status' });
  const preview = el('img', { hidden: true, alt: 'รูปที่เลือก' });
  const input = el('input', { type: 'file', accept: image ? 'image/*' : '', onchange: async () => {
    const file = input.files[0];
    if (!file) return;
    const mine = work = readWork(file, image);
    preview.hidden = true;
    say(note, 'wait', 'กำลังเปิดไฟล์...');
    try {
      const { fileName, file: content } = await mine;
      if (work !== mine) return; // เลือกไฟล์อื่นไปแล้ว
      say(note, 'next', `เลือกแล้ว: ${fileName}\nกดปุ่ม "${sendLabel(mission)}" ต่อ`);
      text.textContent = image ? 'เปลี่ยนรูป' : 'เปลี่ยนไฟล์';
      input.form.dataset.unsent = 'เลือกไฟล์แล้ว แต่ยังไม่ได้กดส่งให้คุณครู';
      if (image) Object.assign(preview, { src: 'data:image/jpeg;base64,' + content, hidden: false });
    } catch (err) {
      if (work !== mine) return;
      work = null;
      delete input.form.dataset.unsent;
      say(note, 'bad', err.message);
    }
    input.value = ''; // เลือกไฟล์เดิมซ้ำได้
  } });
  return { box: el('div', { className: 'stack file-pick' }, el('label', { className: 'btn btn-blue' }, input, text), preview, note), read: () => {
    if (!work) throw new Error(image ? 'เลือกรูปก่อน' : 'เลือกไฟล์ก่อน');
    return work;
  } };
}

async function readWork(file, image) {
  if (image) {
    const picture = await shrinkImage(file).catch(() => { throw new Error('เปิดไฟล์นี้ไม่ได้ ต้องเป็นรูปภาพ'); });
    return { fileName: file.name, file: picture.split(',')[1] };
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`ไฟล์ใหญ่เกิน ${MAX_FILE_MB} MB`);
  const content = await readBase64(file);
  if (!/\.sb3$/i.test(file.name) || !content.startsWith('UEsDB')) throw new Error('ต้องเป็นไฟล์ .sb3 จากโปรแกรม Scratch');
  return { fileName: file.name, file: content };
}

function readBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1] || '');
    reader.onerror = () => reject(new Error('อ่านไฟล์นี้ไม่ได้ ลองเลือกใหม่'));
    reader.readAsDataURL(file);
  });
}
