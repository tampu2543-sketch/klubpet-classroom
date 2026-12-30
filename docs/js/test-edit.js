// แบบทดสอบของครู: สร้างและแก้ข้อสอบ ดูผลของห้อง และตรวจทานข้อตอบสั้น

let openedTest = ''; // จำแบบทดสอบและแท็บที่เปิดล่าสุดไว้ เผื่อเปลี่ยนห้อง
let testTab = 0;

function testManagePage() {
  return loadPage(async (page) => {
    let latest = await callApi('testList');
    const show = (testId, reply = latest, note = '') => {
      if (!page.isConnected) return;
      unsaved = () => false;
      latest = reply;
      const { units, tests } = latest;
      const test = tests.find((t) => t.testId === testId) || { testId: '', unitId: units[0].unitId, title: '', published: false, learners: 0, questions: [emptyQuestion()] };
      openedTest = test.testId;
      const row = (t, label, status) => el('button', { type: 'button', className: 'topic-row' + (t === openedTest ? ' on' : ''), onclick: () => { if (canLeave()) show(t); } }, el('span', {}, label), status);
      const list = el('section', { className: 'panel stack' }, el('h3', {}, 'แบบทดสอบทั้งหมด'),
        ...tests.map((t) => row(t.testId, `${t.title} (${t.questions.length} ข้อ)`, pill(t.published ? ['เผยแพร่แล้ว', 'p-ok'] : ['ฉบับร่าง', 'p-todo']))),
        row('', '+ สร้างแบบทดสอบใหม่', ''), ENV === 'test' ? sampleTestButton(show) : '');
      const box = el('div', { className: 'stack' });
      const editor = testEditor(test, units, show, note); // สร้างครั้งเดียว สลับไปดูผลแล้วกลับมา ข้อที่พิมพ์ค้างยังอยู่
      const open = () => box.replaceChildren(testTab && test.testId ? resultView(test) : editor);
      const tabs = test.testId ? choiceButtons([[0, 'ข้อสอบ'], [1, 'ผลของห้อง']], testTab, (i) => { testTab = i; open(); }) : '';
      open();
      page.replaceChildren(el('div', { className: 'manage' }, list, el('div', { className: 'stack' }, tabs, box)));
    };
    show(openedTest);
  });
}

function sampleTestButton(show) {
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังใส่...', async () => {
    const { testId } = await saveApi('fillSampleTest');
    show(testId, await callApi('testList'));
  }) }, 'ใส่แบบทดสอบตัวอย่าง');
  return el('div', { className: 'rule stack' }, el('small', {}, 'เฉพาะระบบทดลอง'), button, message);
}

function testEditor(test, units, show, note) {
  const questions = test.questions.map((q) => ({ ...q, options: [...q.options] }));
  const title = el('input', { value: test.title, required: true, maxLength: 100 });
  const unit = el('select', {}, ...units.map((u) => el('option', { value: u.unitId }, u.title)));
  unit.value = test.unitId;
  const published = el('input', { type: 'checkbox', checked: test.published });
  const message = el('p', { className: 'message', role: 'status' }, note);
  const save = el('button', { className: 'btn btn-pink' }, 'บันทึก');
  const rows = el('div');
  let confirmed = false;
  const changed = () => {
    confirmed = false;
    unsaved = () => true;
    save.textContent = 'บันทึก';
    message.textContent = 'มีการแก้ที่ยังไม่ได้บันทึก';
  };
  const draw = () => rows.replaceChildren(questionEditor(questions, (work) => { work(); draw(); changed(); }, true));
  draw();

  const onsubmit = (event) => {
    event.preventDefault();
    busy(save, message, 'กำลังบันทึก...', async () => {
      checkLeftover(event.target);
      const reply = await whileLocked(event.target.closest('.manage'), () => saveApi('saveTest', { testId: test.testId, title: title.value, unitId: unit.value, published: published.checked, questions: readQuestions(questions), confirmed }));
      if (reply.learners) {
        confirmed = true;
        save.textContent = 'ยืนยันการเปลี่ยน';
        return `มีนักเรียนทำแบบทดสอบนี้แล้ว ${reply.learners} คน ถ้าแก้ข้อสอบ คะแนนครั้งแรกของแต่ละคนจะมาจากข้อสอบไม่เหมือนกัน ผลเดิมยังเก็บไว้ กดยืนยันถ้าต้องการเปลี่ยน`;
      }
      show(reply.testId, reply, savedNote(published.checked ? 'บันทึกแล้ว นักเรียนทำได้เลย' : 'บันทึกแล้ว เป็นฉบับร่าง นักเรียนยังไม่เห็น'));
    });
  };
  return el('form', { className: 'panel stack', onsubmit, oninput: changed },
    el('div', { className: 'row spread' }, el('h2', {}, test.title || 'แบบทดสอบใหม่'), test.learners ? el('small', {}, `มีคนทำแล้ว ${test.learners} คน`) : ''),
    el('label', {}, 'ชื่อแบบทดสอบ', title), el('label', {}, 'หน่วยการเรียนรู้', unit), rows,
    el('label', {}, published, ' เผยแพร่ให้นักเรียนทำ'), el('div', { className: 'save-bar' }, save, message));
}

function resultView(test) {
  return loadPage(async function draw(page) {
    const { students, answers } = await callApi('testResults', { testId: test.testId, classId });
    const byId = new Map(students.map((s) => [s.studentId, s.attempts]));
    const time = (a) => (a.seconds === '' ? 'ไม่ทราบเวลา' : clock(a.seconds));
    const show = (a) => `${a.correct}/${a.total} (${time(a)})`;
    const rows = classStudents().map((s) => {
      const attempts = byId.get(s.studentId) || [];
      const [first] = attempts;
      return [s.studentId, s.name, first ? `${first.correct}/${first.total}` : 'ยังไม่ทำ', first ? time(first) : '-', String(attempts.length), attempts.slice(1).map(show).join(' → ') || '-'];
    });
    const message = el('p', { className: 'message', role: 'status' });
    const fix = (a) => {
      const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังบันทึก...', async () => {
        await whileLocked(page, async () => {
          await saveApi('fixAnswer', { questionId: a.questionId, answer: a.answer, correct: !a.correct });
          await draw(page); // วาดทับที่เดิม จอไม่กระโดดกลับขึ้นบน ตรวจคำตอบถัดไปต่อได้
        });
      }) }, a.correct ? 'เปลี่ยนเป็นไม่ถูก' : 'เปลี่ยนเป็นถูก');
      return button;
    };
    page.replaceChildren(
      el('section', { className: 'panel stack' }, el('h3', {}, 'ผลของห้อง: ' + test.title), el('small', {}, 'ครั้งแรกคือคะแนนที่ใช้ในงานวิจัย เวลาเป็นนาที:วินาที'),
        rows.length ? table(['รหัส', 'ชื่อ', 'ครั้งแรก', 'เวลาครั้งแรก', 'ทำ (ครั้ง)', 'ครั้งต่อมา'], rows) : 'ยังไม่มีนักเรียนในห้องนี้'),
      test.questions.some((q) => q.type === 'short') || answers.length ? el('section', { className: 'panel stack' }, el('h3', {}, 'ตรวจทานข้อตอบสั้น'),
        el('small', {}, 'คำตอบทุกแบบที่นักเรียนพิมพ์ แก้แล้วมีผลกับทุกคนที่ตอบเหมือนกัน รวมคนที่ตอบทีหลัง'),
        ...(answers.length ? answers.map((a) => el('div', { className: 'question stack' }, el('small', {}, a.question),
          el('div', { className: 'row spread' }, el('span', {}, el('b', {}, a.answer), ` · ${a.count} ครั้ง · `,
            el('span', { className: a.correct ? 'right' : 'wrong' }, `${a.correct ? '✓ ถูก' : '✗ ไม่ถูก'}${a.fixed ? ' (ครูแก้)' : ''}`)), fix(a)))) : ['ยังไม่มีคำตอบ']), message) : '');
  });
}
