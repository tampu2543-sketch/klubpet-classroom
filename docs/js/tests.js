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
  return el('article', { className: 'panel stack' },
    el('div', { className: 'topic-top' }, el('span', { className: 'num-badge' }, String(i + 1)),
      el('div', {}, el('h3', {}, test.title), el('small', {}, `${test.questions} ข้อ · ${done ? `ทำไปแล้ว ${test.attempts} ครั้ง` : 'ยังไม่เคยทำ'}`))),
    done ? el('p', { className: 'got' }, star(), PRAISE) : '',
    testButtons(test, page, done));
}

function testButtons({ testId, title }, page, done) {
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
    done ? open('ดูเฉลย', '', async () => reviewView({ testId, title }, await callApi('testReview', { testId }), page)) : '',
    open(done ? 'ทำอีกครั้ง' : 'เริ่มทำ', done ? 'btn-blue' : 'btn-pink', async () => quizView(testId, await callApi('startTest', { testId }), page))), message);
}

const backToTests = () => el('button', { className: 'btn', type: 'button', onclick: render }, 'กลับหน้าแบบทดสอบ');

function quizView(testId, { title, questions }, page) {
  const fields = questions.map((q, i) => questionField(q, i, 'q' + i));
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn btn-pink' }, 'ส่งคำตอบ');
  const warn = (event) => event.preventDefault(); // เตือนถ้าปิดหน้าทั้งที่ยังไม่ส่ง
  const requestId = crypto.randomUUID(); // หนึ่งครั้งที่ทำใช้รหัสเดียว ส่งซ้ำจึงไม่นับเป็นครั้งใหม่
  let confirmed = false;
  window.addEventListener('beforeunload', warn);
  leavePage = () => window.removeEventListener('beforeunload', warn);

  const onsubmit = (event) => {
    event.preventDefault();
    const answers = fields.map(readAnswer);
    const blank = answers.flatMap((a, i) => (a === null ? [i + 1] : []));
    if (blank.length && !confirmed) {
      confirmed = true;
      message.textContent = `ยังไม่ได้ตอบข้อ ${blank.join(', ')} กลับไปตอบได้ หรือกดส่งอีกครั้งถ้าทำไม่ได้จริง ๆ`;
      return;
    }
    busy(button, message, 'กำลังส่ง อย่าปิดหน้า', async () => {
      box.inert = true;
      try {
        await callApi('submitTest', { testId, requestId, answers: Object.fromEntries(questions.map((q, i) => [q.questionId, answers[i]])) });
      } finally {
        box.inert = false;
      }
      if (!page.isConnected) return;
      closePage();
      page.replaceChildren(el('section', { className: 'panel stack' }, el('h2', {}, title), el('p', { className: 'got' }, star(), PRAISE), testButtons({ testId, title }, page, true), el('div', {}, backToTests())));
      window.scrollTo(0, 0);
    });
  };
  const box = el('div', { className: 'stack' }, ...fields);
  return el('form', { className: 'panel stack', onsubmit, oninput: () => { confirmed = false; message.textContent = ''; } },
    el('h2', {}, title), el('small', {}, `${questions.length} ข้อ ไม่จับเวลาบังคับ ค่อย ๆ ทำได้`), box, message, el('div', {}, button));
}

const reviewView = (test, answers, page) => el('section', { className: 'panel stack' }, el('h2', {}, 'เฉลย: ' + test.title),
  el('small', {}, 'คำตอบครั้งล่าสุด'), ...answers.map((q, i) => questionField(q, i, 'r' + i, true)), testButtons(test, page, true), el('div', {}, backToTests()));
