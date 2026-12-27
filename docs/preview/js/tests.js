// แบบทดสอบของนักเรียน: ทำซ้ำได้ ไม่แสดงตัวเลขคะแนน เฉลยมาจากหลังบ้านเมื่อส่งแล้วเท่านั้น

const PRAISE = 'เก่งมาก ทำเสร็จแล้ว';

function testsPage() {
  return loadPage(async (page) => {
    const tests = await callApi('tests');
    page.replaceChildren(el('div', { className: 'row spread' }, el('h2', {}, 'แบบทดสอบ'), el('small', {}, 'ทำซ้ำได้ ดูเฉลยรายข้อหลังทำเสร็จ')),
      ...(tests.length ? tests.map((t, i) => testCard(t, i, page)) : [el('p', { className: 'panel' }, 'ยังไม่มีแบบทดสอบ')]));
  });
}

function testCard(test, i, page) {
  const done = test.attempts > 0;
  const started = !!draftOf(test.testId, test.attempts).saved;
  return el('article', { className: 'panel stack' },
    el('div', { className: 'topic-top' }, el('span', { className: 'num-badge' }, String(i + 1)),
      el('div', {}, el('h3', {}, test.title), el('small', {}, `${test.questions} ข้อ · ${done ? `ทำไปแล้ว ${test.attempts} ครั้ง` : 'ยังไม่เคยทำ'}`))),
    done ? el('p', { className: 'right' }, '✓ ' + PRAISE) : '',
    started ? el('p', {}, 'มีคำตอบที่ทำค้างไว้') : '',
    testButtons(test, page, started));
}

function testButtons(test, page, started = false) {
  const { testId } = test;
  const done = test.attempts > 0;
  const message = el('p', { className: 'message', role: 'status' });
  const open = (text, color, work) => {
    const button = el('button', { className: 'btn ' + color, type: 'button', onclick: () => busy(button, message, 'กำลังเปิด...', async () => {
      const view = await work();
      if (!page.isConnected) return;
      page.replaceChildren(view);
      window.scrollTo(0, 0);
    }) }, text);
    return button;
  };
  return el('div', { className: 'stack' }, el('div', { className: 'row' },
    done ? open('ดูเฉลย', 'btn-blue', async () => reviewView(test, await callApi('testReview', { testId }), page)) : '',
    open(started ? 'ทำต่อ' : done ? 'ทำอีกครั้ง' : 'เริ่มทำ', done && !started ? '' : 'btn-pink', async () => quizView(test, await callApi('startTest', { testId }), page))), message);
}

const backToTests = () => el('button', { className: 'btn', type: 'button', onclick: render }, 'กลับหน้าแบบทดสอบ');

function quizView(test, { title, questions }, page) {
  const { testId } = test;
  const draft = draftOf(testId, test.attempts);
  const fields = questions.map((q, i) => questionField(withAnswer(q, draft.saved?.value), i, 'q' + i));
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn btn-pink' }, 'ส่งคำตอบ');
  const count = el('span', {});
  const goBack = el('button', { className: 'btn btn-pink', type: 'button', onclick: () => { ask(false); markBlank(fields); } }, 'กลับไปตอบให้ครบ');
  const sendAnyway = el('button', { className: 'btn', type: 'button', onclick: () => { ask(false); send(); } }, 'ส่งเลย ทำข้อที่เหลือไม่ได้');
  const warn = (event) => event.preventDefault(); // เตือนถ้าปิดหน้าทั้งที่ยังไม่ส่ง
  const requestId = draft.saved?.requestId || crypto.randomUUID(); // หนึ่งครั้งที่ทำใช้รหัสเดียว ส่งซ้ำจึงไม่นับเป็นครั้งใหม่
  window.addEventListener('beforeunload', warn);
  leavePage = () => window.removeEventListener('beforeunload', warn);

  const blankNumbers = () => fields.flatMap((field, i) => (readAnswer(field) === null ? [i + 1] : []));
  const showCount = () => { count.textContent = `ตอบแล้ว ${fields.length - blankNumbers().length} จาก ${fields.length} ข้อ`; };

  // มีข้อว่างต้องกดอีกปุ่มเพื่อยืนยัน กดปุ่มเดิมรัว ๆ จึงไม่ส่งชุดที่ยังไม่ครบ
  function ask(on) {
    button.hidden = count.hidden = on;
    goBack.hidden = sendAnyway.hidden = !on;
    say(message, 'bad', on ? `ยังไม่ได้ตอบข้อ ${blankNumbers().join(', ')}` : '');
  }

  const onsubmit = (event) => {
    event.preventDefault();
    if (blankNumbers().length) ask(true);
    else send();
  };
  const send = () => {
    busy(button, message, 'กำลังส่ง อย่าปิดหน้า', async () => {
      box.inert = true;
      try {
        await sendWork('submitTest', { testId, requestId, answers: readAnswers(questions, fields) }, 'คำตอบ');
      } finally {
        box.inert = false;
      }
      draft.clear();
      if (!page.isConnected) return;
      closePage();
      page.replaceChildren(el('section', { className: 'panel stack' }, el('h2', {}, title), cheer(), el('p', { className: 'got' }, PRAISE), testButtons({ ...test, attempts: test.attempts + 1 }, page), el('div', {}, backToTests())));
      window.scrollTo(0, 0);
    });
  };
  const box = el('div', { className: 'stack' }, ...fields);
  const oninput = () => {
    ask(false);
    showCount();
    draft.save(requestId, readAnswers(questions, fields));
  };
  ask(false);
  showCount();
  return el('form', { className: 'panel stack', onsubmit, oninput },
    el('h2', {}, title), el('small', {}, `${questions.length} ข้อ ไม่จับเวลาบังคับ ค่อย ๆ ทำได้`), draft.saved ? el('p', { className: 'rule' }, 'คำตอบที่ทำค้างไว้ยังอยู่ ทำต่อได้เลย') : '',
    box, message, el('div', { className: 'row quiz-send' }, goBack, sendAnyway, button, count));
}

const reviewView = (test, answers, page) => el('section', { className: 'panel stack' }, el('h2', {}, 'เฉลย: ' + test.title),
  el('small', {}, 'คำตอบครั้งล่าสุด'), ...answers.map((q, i) => questionField(q, i, 'r' + i, true)), testButtons(test, page), el('div', {}, backToTests()));
