// ส่วนแก้ภารกิจในหน้าจัดการเรื่องเรียนของครู

// แยกข้อความที่วางเป็นข้อ ๆ: ข้อขึ้นต้นด้วยเลข ตัวเลือกขึ้นต้นด้วย ก. ข. ค. และ * หน้าข้อที่ถูก
function parseQuestions(text) {
  const questions = [];
  for (const line of text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const last = questions.at(-1);
    const start = line.match(/^(?:ข้อ(?:ที่)?\s*)?\d+\s*[.)](?!\d)\s*(.+)$/);
    const option = line.match(/^(\*?)\s*(?:[ก-ฮ]|[a-fA-F])[.)]\s*(\*?)\s*(.+)$/);
    if (start) questions.push({ question: start[1], options: [], answer: -1 });
    else if (option && last) {
      if (option[1] || option[2]) last.answer = last.options.length;
      last.options.push(option[3]);
    } else if (!last || last.options.length) questions.push({ question: line, options: [], answer: -1 });
    else last.question += ' ' + line;
  }
  return questions;
}

const emptyQuestion = () => ({ question: '', options: ['', ''], answer: -1 });

// ตัวเลือกที่เว้นว่างไม่ส่งไป และเลื่อนเลขเฉลยให้ตรง ข้อตอบสั้นรับคำตอบบรรทัดละแบบ
function readQuestions(questions) {
  return questions.map((q) => {
    if (q.type === 'short') return { type: 'short', question: q.question, accepted: q.accepted.filter((a) => a.trim()) };
    const kept = q.options.map((text, i) => ({ text, i })).filter((o) => o.text.trim());
    return { type: 'choice', question: q.question, options: kept.map((o) => o.text), answer: kept.findIndex((o) => o.i === q.answer) };
  });
}

function missionEditor(topic, changed) {
  const list = topic.missions.map((m) => ({ ...m, questions: m.questions.map((q) => ({ ...q, options: [...q.options] })) }));
  if (topic.kind !== 'worksheet' && !list.some((m) => m.main)) {
    list.unshift({ main: true, type: 'sb3', prompt: 'ทำชิ้นงานตามโจทย์ แล้วส่งไฟล์ .sb3', required: true, questions: [] });
  }
  const rows = el('div', { className: 'stack' });
  const type = el('select', {}, ...Object.entries(MISSION_NAMES).map(([value, name]) => el('option', { value }, name)));
  type.addEventListener('input', (e) => e.stopPropagation()); // แค่เลือกชนิด ยังไม่ใช่การแก้
  const update = (work) => { work(); draw(); changed(); };
  const add = el('button', { className: 'btn btn-blue', type: 'button', onclick: () => update(() => list.push({
    main: false, type: type.value, prompt: '', required: true, questions: type.value === 'choice' ? [emptyQuestion()] : [],
  })) }, 'เพิ่มภารกิจ');

  function draw() {
    rows.replaceChildren(...list.map((m, i) => {
      const prompt = el('textarea', { rows: 2, maxLength: 1000, value: m.prompt, oninput: () => { m.prompt = prompt.value; } });
      const required = el('input', { type: 'checkbox', checked: m.required, onchange: () => { m.required = required.checked; } });
      return el('section', { className: 'mission-edit stack' },
        el('div', { className: 'row spread' }, el('b', {}, missionTitle(m, i, topic.kind)),
          m.main ? pill(['บังคับเสมอ', 'p-now']) : el('button', { className: 'btn', type: 'button', onclick: () => {
            if (!m.prompt.trim() || confirm(`ลบ "${m.prompt.trim().slice(0, 60)}"${m.questions.length ? ` และข้อสอบ ${m.questions.length} ข้อ` : ''} ไหม\n\nจะลบจริงเมื่อกดบันทึก งานที่นักเรียนส่งแล้วยังเก็บไว้`)) update(() => list.splice(i, 1));
          } }, 'ลบภารกิจ')),
        el('label', {}, 'คำถามหรือคำสั่งถึงนักเรียน', prompt),
        m.type === 'choice' ? questionEditor(m.questions, update) : '',
        m.main ? '' : el('label', {}, required, ' บังคับ (ต้องส่งก่อน เรื่องถัดไปจึงเปิด)'));
    }));
  }
  draw();

  const read = () => list.map((m) => ({ ...m, questions: readQuestions(m.questions) }));
  const task = isTask(topic);
  return { read, box: el('div', { className: 'stack' }, el('h3', {}, task ? 'งานที่ต้องส่ง' : 'ภารกิจ'),
    topic.kind === 'worksheet' ? el('small', {}, 'ตอนนี้ใช้ใบงานกระดาษ ครูกรอกคะแนนในหน้ากรอกคะแนน ภารกิจในเว็บไม่นับ E1') : '',
    rows, task ? '' : el('div', { className: 'row' }, el('label', {}, 'ชนิดภารกิจ', type), add)) };
}

// ข้อความที่พิมพ์แล้วแต่ลืมกดปุ่มเพิ่ม ให้หยุดก่อนบันทึก ไม่อย่างนั้นจะหายไปเงียบ ๆ
function checkLeftover(form) {
  const left = [...form.querySelectorAll('[data-leftover]')].find((box) => box.value.trim() && !box.closest('[hidden]'));
  if (!left) return;
  left.closest('details')?.setAttribute('open', '');
  left.focus();
  throw new Error(left.dataset.leftover);
}

// withShort: แบบทดสอบมีข้อตอบสั้นได้ ภารกิจเลือกตอบไม่มี
function questionEditor(questions, update, withShort = false) {
  const paste = el('textarea', { rows: 6, placeholder: '1. คำถามข้อแรก\nก. ตัวเลือก\n*ข. ตัวเลือกที่ถูก\n2. คำถามข้อสอง' });
  paste.dataset.leftover = 'ข้อสอบที่วางไว้ยังไม่ได้แยกเป็นข้อ กด "แยกเป็นข้อ" ก่อน หรือลบข้อความออก แล้วกดบันทึกอีกครั้ง';
  paste.addEventListener('input', (e) => e.stopPropagation());
  const note = el('p', { className: 'message', role: 'status' });
  const split = () => {
    const found = parseQuestions(paste.value);
    if (!found.length) { note.textContent = 'ยังไม่มีข้อความให้แยก'; return; }
    const filled = questions.filter((q) => q.question.trim() || q.options.some((o) => o.trim()));
    update(() => questions.splice(0, questions.length, ...filled, ...found));
  };
  const small = (text, onclick) => el('button', { className: 'btn', type: 'button', onclick }, text);
  return el('div', { className: 'stack' },
    ...questions.map((q, n) => {
      const group = 'answer-' + crypto.randomUUID();
      const question = el('textarea', { rows: 1, maxLength: 500, value: q.question, placeholder: 'คำถาม', oninput: () => { q.question = question.value; } });
      question.setAttribute('aria-label', `คำถามข้อ ${n + 1}`);
      const warning = el('small', { className: 'wrong', hidden: q.answer >= 0 }, 'ยังไม่ได้เลือกข้อที่ถูก');
      return el('div', { className: 'question stack' },
        el('div', { className: 'line' }, el('b', {}, `${n + 1}.`), question, small('ลบข้อ', () => { if (!q.question.trim() || confirm(`ลบข้อ ${n + 1} "${q.question.trim().slice(0, 60)}" ไหม`)) update(() => questions.splice(n, 1)); })),
        ...(q.type === 'short' ? [acceptedEditor(q)] : [...q.options.map((text, i) => {
          const radio = el('input', { type: 'radio', name: group, checked: q.answer === i, onchange: () => { q.answer = i; warning.hidden = true; } });
          radio.setAttribute('aria-label', `ตัวเลือก ${i + 1} เป็นข้อที่ถูก`);
          const option = el('input', { value: text, placeholder: `ตัวเลือก ${i + 1}`, oninput: () => { q.options[i] = option.value; } });
          return el('div', { className: 'line' }, radio, option);
        }),
        warning, el('div', {}, small('+ ตัวเลือก', () => update(() => q.options.push(''))))]));
    }),
    el('div', { className: 'row' }, small(withShort ? '+ ข้อเลือกตอบ' : '+ เพิ่มข้อ', () => update(() => questions.push(emptyQuestion()))),
      withShort ? small('+ ข้อตอบสั้น', () => update(() => questions.push({ type: 'short', question: '', options: [], accepted: [] }))) : ''),
    el('details', {}, el('summary', {}, 'วางหลายข้อพร้อมกัน'),
      el('div', { className: 'stack' }, el('small', {}, 'ขึ้นต้นข้อด้วยเลข ตัวเลือกด้วย ก. ข. ค. และใส่ * หน้าข้อที่ถูก แยกแล้วตรวจแก้ได้ก่อนบันทึก'), paste, el('div', {}, small('แยกเป็นข้อ', split)), note)));
}

function acceptedEditor(q) {
  const accepted = el('textarea', { rows: 2, value: q.accepted.join('\n'), placeholder: 'บรรทัดละแบบ เช่น\n40\nสี่สิบ', oninput: () => { q.accepted = accepted.value.split('\n'); } });
  return el('label', {}, 'คำตอบที่ยอมรับ (บรรทัดละแบบ ไม่สนช่องว่าง ตัวพิมพ์ และเลขไทย)', accepted);
}
