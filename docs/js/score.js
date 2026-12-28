// หน้าครู: กรอกคะแนนทั้งห้อง และตรวจชิ้นงานทีละคน ใช้ข้อมูลชุดเดียวกับหน้ารายคน

const HELP_LEVELS = [['', 'ยังไม่ระบุ'], [0, '0 ทำเอง'], [1, '1 แนะนำเล็กน้อย'], [2, '2 แนะนำใกล้ชิด'], [3, '3 ช่วยแล้วยังทำไม่ได้']];
const LEVEL_NAMES = ['ปรับปรุง', 'พอใช้', 'ดี', 'ดีมาก'];
const PASS_PERCENT = 80;
const PASS_RUBRIC = 13;
const mean = (numbers) => sum(numbers) / numbers.length;
const arabicDigits = (text) => text.replace(/[๐-๙]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'.indexOf(d));
const starsFor = (score, full) => Math.max(5, Math.round((score / full) * 10));
const classStudents = () => roster.students.filter((s) => s.classIds.includes(classId));
const workName = (topic) => (isTask(topic) ? topic.title : `ตอน ${topic.sort} ${topic.kind === 'worksheet' ? 'ใบงาน' : 'ชิ้นงานฝึกปฏิบัติ'}: ${topic.title}`);

// แก้หรือเปลี่ยนรายการระหว่างบันทึกไม่ได้ ไม่อย่างนั้นที่เห็นบนจอจะไม่ตรงกับที่บันทึก
async function whileLocked(box, work) {
  box.inert = true;
  try {
    return await work();
  } finally {
    box.inert = false;
  }
}

// ช่องเลือกงาน เปลี่ยนแล้วไปที่อยู่ใหม่ ปุ่มย้อนกลับจึงใช้ได้
function topicPicker(page, topics, topicId, note = () => '') {
  const select = el('select', { onchange: () => {
    if (canLeave()) location.hash = `#${page}/${select.value}`;
    else select.value = topicId;
  } }, ...topics.map((t) => el('option', { value: t.topicId }, workName(t) + note(t))));
  select.value = topicId;
  select.setAttribute('aria-label', 'เลือกงาน');
  return select;
}

const lastTopic = { grid: 'T1', grade: 'T2' }; // กลับมาหน้าเดิมแล้วอยู่ที่งานเดิม
let scoreSaves = Promise.resolve(); // คะแนนที่กำลังบันทึก รอให้เสร็จก่อนอ่านใหม่ ไม่อย่างนั้นจะเห็นค่าเก่า

// อ่านคะแนนหลังบันทึกที่ค้างอยู่เสร็จแล้ว ไฟล์ส่งออกและภาพรวมจะได้ไม่ขาดคนล่าสุด
async function callAfterSaves(action, data) {
  await scoreSaves;
  return callApi(action, data);
}

const noStudents = () => el('div', { className: 'panel stack' }, el('p', {}, 'ยังไม่มีนักเรียนในห้องนี้'), el('div', {}, linkButton('#students', 'ไปเพิ่มนักเรียน')));

function scorePage(name, draw) {
  const [page, topicId, studentId] = location.hash.slice(1).split('/');
  if (page === name && topicId) lastTopic[name] = topicId;
  if (!classStudents().length) return noStudents();
  return loadPage(async (box) => {
    const data = await callAfterSaves('scores', { classId, topicId: lastTopic[name] });
    if (!box.isConnected) return;
    const rows = new Map(data.students.map((s) => [s.studentId, s]));
    const students = classStudents().map((s) => ({ ...rows.get(s.studentId), name: s.name, nickname: s.nickname }));
    draw(box, data, students, studentId);
  });
}

// ---------- กรอกคะแนนทั้งห้อง ----------
const gridPage = () => scorePage('grid', (box, { topics, fullScore }, students) => {
  const topicId = lastTopic.grid;
  const paper = topics.find((t) => t.topicId === topicId).kind === 'worksheet';
  const counter = el('span', { className: 'pill p-now' });
  const average = el('span', { className: 'pill p-ok' });
  const status = el('b', { role: 'status' });
  let pending = new Map();
  let saving = false;
  let failed = '';
  let timer;

  // หน้านี้ไม่เปิดชิ้นงาน แก้ตัวเลขของคนที่ตรวจแล้วจึงยังผูกกับฉบับเดิมที่ครูตรวจ
  const versionIds = new Map(students.map((s) => [s.studentId, isGraded(s) ? s.gradedId : lastVersion(s)?.submissionId || '']));

  const rows = students.map((s, i) => {
    const input = el('input', { value: s.status === 'not_submitted' ? '' : String(s.score), inputMode: 'numeric', autocomplete: 'off', maxLength: 3 });
    const stars = el('small');
    const skip = el('button', { type: 'button', className: 'pill', onclick: () => {
      if (s.score !== '' && !confirm(`${s.name} มีคะแนน ${s.score} แล้ว เปลี่ยนเป็นไม่ส่งไหม`)) return;
      s.status = s.status ? '' : 'not_submitted';
      s.score = '';
      s.bad = false;
      input.value = '';
      input.classList.remove('bad');
      queue(s);
    } }, 'ไม่ส่ง');
    input.setAttribute('aria-label', `คะแนนของ ${s.name}`);
    input.addEventListener('input', () => {
      const text = arabicDigits(input.value.trim());
      s.bad = text !== '' && !(/^\d+$/.test(text) && Number(text) <= fullScore);
      input.classList.toggle('bad', s.bad);
      if (s.bad) { pending.delete(s.studentId); show(); return; }
      s.score = text === '' ? '' : Number(text);
      s.status = '';
      queue(s);
    });
    input.addEventListener('keydown', (e) => {
      const digit = e.code?.match(/^Digit(\d)$/)?.[1];
      if (digit && e.key !== digit && !/[๐-๙]/.test(e.key) && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { // แป้นเป็นภาษาไทยอยู่ ปุ่มเลขก็ยังได้เลข
        e.preventDefault();
        input.setRangeText(digit, input.selectionStart, input.selectionEnd, 'end');
        input.dispatchEvent(new Event('input'));
        return;
      }
      const move = { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!move) return;
      e.preventDefault();
      rows[i + move]?.input.select();
      rows[i + move]?.input.focus();
    });
    const draw = () => {
      skip.classList.toggle('p-lock', !!s.status);
      skip.classList.toggle('p-todo', !s.status);
      skip.setAttribute('aria-pressed', !!s.status);
      stars.textContent = s.stars === '' ? (!paper && !s.versions.length ? 'ยังไม่ส่ง' : '') : `${s.stars} ดาว`;
    };
    return { s, input, draw, row: el('div', { className: 'score-row' }, el('span', {}, String(i + 1)), el('span', {}, s.name), input, paper ? skip : '', stars) };
  });

  function show() {
    rows.forEach((r) => r.draw());
    const scores = students.map((s) => s.score).filter((v) => v !== '');
    const missing = students.filter((s) => s.status).length;
    counter.textContent = `กรอกแล้ว ${scores.length}/${students.length} คน${missing ? ` · ไม่ส่ง ${missing}` : ''}`;
    average.textContent = scores.length ? `เฉลี่ย ${mean(scores).toFixed(1)} / ${fullScore}` : 'ยังไม่มีคะแนน';
    status.className = failed || students.some((s) => s.bad) ? 'message' : saving || pending.size ? '' : 'right';
    status.textContent = students.some((s) => s.bad) ? `ช่องสีแดงยังไม่บันทึก ต้องเป็นเลข 0 ถึง ${fullScore}`
      : failed ? `ยังไม่ได้บันทึก: ${failed}` : saving || pending.size ? 'กำลังบันทึก...' : '✓ บันทึกครบแล้ว';
    retry.hidden = !failed;
  }

  function queue(s) {
    pending.set(s.studentId, { studentId: s.studentId, submissionId: versionIds.get(s.studentId), score: s.score, status: s.status });
    clearTimeout(timer);
    timer = setTimeout(flush, 1200);
    show();
  }

  function flush() {
    clearTimeout(timer);
    if (!saving) scoreSaves = save();
  }

  async function save() {
    failed = '';
    const token = sessionStorage.getItem(TOKEN_KEY); // กดออกจากระบบระหว่างบันทึก คะแนนชุดหลังยังต้องส่งได้
    while (pending.size && !failed) {
      const batch = pending;
      pending = new Map();
      saving = true;
      show();
      try {
        const { stars } = await saveApi('saveScores', { topicId, rows: [...batch.values()] }, token);
        students.forEach((s) => { if (s.studentId in stars) s.stars = stars[s.studentId]; });
      } catch (err) {
        failed = err.message;
        pending = new Map([...batch, ...pending]);
        if (!box.isConnected) alert(`คะแนน ${pending.size} คนยังไม่ได้บันทึก (${failed}) เปิดหน้ากรอกคะแนนแล้วกรอกใหม่`);
      }
    }
    saving = false;
    show();
  }

  const retry = el('button', { className: 'btn', type: 'button', onclick: flush }, 'ลองบันทึกอีกครั้ง');
  unsaved = () => {
    const bad = students.filter((s) => s.bad).length;
    return bad ? `คะแนนในช่องสีแดง ${bad} คนยังไม่ได้บันทึก เพราะต้องเป็นเลข 0 ถึง ${fullScore}` : failed ? `คะแนน ${pending.size} คนยังไม่ได้บันทึก (${failed})` : saving || pending.size ? 'auto' : false;
  };
  window.addEventListener('online', flush); // เน็ตกลับมาแล้วส่งที่ค้างให้เอง
  leavePage = () => {
    window.removeEventListener('online', flush);
    if (user?.role === 'teacher') flush(); // หมดเวลาแล้วนักเรียนล็อกอินต่อ ห้ามส่งคะแนนด้วยเซสชันของนักเรียน
  };

  const half = Math.ceil(rows.length / 2);
  box.replaceChildren(el('section', { className: 'panel stack' },
    topicPicker('grid', topics.filter((t) => !isTask(t)), topicId),
    el('p', { className: 'muted' }, 'พิมพ์คะแนนแล้วกด Enter เพื่อไปคนถัดไป (ลูกศรขึ้นลงก็ได้) บันทึกให้เอง · ช่องว่าง = ยังไม่ตรวจ · 0 = ได้ศูนย์'),
    el('div', { className: 'row score-status' }, status, retry, counter, average),
    el('div', { className: 'score-columns' }, el('div', {}, ...rows.slice(0, half).map((r) => r.row)), el('div', {}, ...rows.slice(half).map((r) => r.row)))));
  show();
});

// ---------- ตรวจชิ้นงานทีละคน ----------
const lastVersion = (s) => s.versions.at(-1);
const isGraded = (s) => s.score !== '' || s.levels.length > 0;
const isWaiting = (s) => s.versions.length > 0 && (!isGraded(s) || s.gradedId !== lastVersion(s).submissionId);

function choiceButtons(labels, selected, pick) {
  const box = el('div', { className: 'choices', role: 'group' });
  const buttons = labels.map(([value, text]) => el('button', { type: 'button', onclick: () => { mark(value); pick(value); } }, text));
  const mark = (value) => buttons.forEach((b, i) => {
    b.classList.toggle('on', labels[i][0] === value);
    b.setAttribute('aria-pressed', labels[i][0] === value);
  });
  mark(selected);
  box.append(...buttons);
  return box;
}

// บันทึกทีละคนอยู่เบื้องหลัง คนที่ไม่สำเร็จค้างในคิวพร้อมเหตุผลจนกว่าจะบันทึกได้ ตรวจคนเดิมซ้ำใช้คะแนนล่าสุด
function saveQueue(send, changed) {
  const items = new Map();
  const next = () => [...items.values()].find((item) => !item.error);
  let running = false;

  async function run() {
    running = true;
    const token = sessionStorage.getItem(TOKEN_KEY); // กดออกจากระบบระหว่างบันทึก คนที่เหลือยังต้องส่งได้
    for (let item = next(); item; item = next()) {
      try {
        await send(item, token);
        if (items.get(item.row.studentId) === item) items.delete(item.row.studentId);
      } catch (err) {
        if (items.get(item.row.studentId) === item) {
          items.delete(item.row.studentId);
          items.set(item.row.studentId, item); // ต่อท้าย ลองใหม่แล้วคนนี้จะไม่ขวางคนอื่น
        }
        for (const failed of err.retry ? items.values() : [item]) failed.error = err.message; // เน็ตหลุด คนที่เหลือก็ส่งไม่ได้ ไม่ต้องรอลองทีละคน
      }
      if (!next()) running = false;
      changed();
    }
  }

  const start = () => { if (!running && next()) scoreSaves = run(); };
  return {
    add(item) { items.set(item.row.studentId, item); start(); changed(); },
    retry() { items.forEach((item) => { item.error = ''; }); start(); changed(); },
    get: (studentId) => items.get(studentId),
    failed: () => [...items.values()].filter((item) => item.error),
    waiting: () => [...items.values()].filter((item) => !item.error),
  };
}

const gradePage = () => scorePage('grade', (box, { topics, waiting = [], fullScore, rubric, rubricVersion }, students, wantedId) => {
  const topicId = lastTopic.grade;
  const topic = topics.find((t) => t.topicId === topicId);
  const pretest = topic.kind === 'pretest_work';
  const project = topic.kind === 'project';
  const total = (s) => (rubric.length ? sum(s.levels) : s.score);
  const left = el('span', { className: 'pill p-now' });
  const average = el('span', { className: 'pill p-ok' });
  const list = el('div', { className: 'panel student-list' });
  const detail = el('div', { className: 'panel stack' });
  let current = students.find((s) => s.studentId === wantedId) || students.find(isWaiting) || students[0];
  let dirty = false;
  let shownAt = 0;
  let newer = ''; // คนที่ส่งฉบับใหม่เข้ามาระหว่างครูตรวจ
  const status = el('b', { role: 'status' });
  const retry = el('button', { className: 'btn', type: 'button', onclick: () => saves.retry() }, 'ลองบันทึกอีกครั้ง');

  const saves = saveQueue(async ({ s, row }, token) => {
    const { stars, versions } = await saveApi('saveScores', { topicId, rubricVersion, rows: [row] }, token);
    Object.assign(s, { stars: stars[s.studentId] ?? '', versions: versions[s.studentId] });
    if (!isWaiting(s)) return;
    newer = ` · ${s.name} ส่งฉบับใหม่เข้ามาระหว่างตรวจ คะแนนที่บันทึกเป็นของฉบับที่ครูเห็น`;
    if (s === current && !dirty) showDetail();
  }, () => {
    if (box.isConnected) { showStatus(); showList(); }
    else if (saves.failed().length && !saves.waiting().length) alert(failedText() + '\nเปิดหน้าตรวจชิ้นงานแล้วให้คะแนนใหม่');
  });
  const failedText = () => `คะแนนยังไม่ได้บันทึก ${saves.failed().length} คน: ${saves.failed().map(({ s }) => s.name).join(', ')} (${saves.failed()[0].error})`;

  unsaved = () => {
    if (dirty) return true;
    return saves.failed().length ? failedText() : saves.waiting().length ? 'auto' : false;
  };
  window.addEventListener('online', saves.retry); // เน็ตกลับมาแล้วส่งที่ค้างให้เอง
  leavePage = () => window.removeEventListener('online', saves.retry);

  function showStatus() {
    const failed = saves.failed().length > 0;
    const count = saves.waiting().length;
    status.className = failed ? 'message' : count ? '' : 'right';
    status.textContent = failed ? failedText() : count ? `กำลังบันทึก ${count} คน ตรวจคนต่อไปได้เลย` : '✓ บันทึกครบแล้ว' + newer;
    retry.hidden = !failed;
  }

  const waitingNote = (t) => (waiting[topics.indexOf(t)] ? ` (รอตรวจ ${waiting[topics.indexOf(t)]})` : '');
  const picker = topicPicker('grade', topics.filter((t) => t.kind !== 'worksheet'), topicId, waitingNote);

  function showList() {
    const graded = students.filter((s) => isGraded(s) && !saves.get(s.studentId)); // นับเฉพาะที่บันทึกลงชีตแล้ว
    const count = students.filter(isWaiting).length;
    waiting[topics.indexOf(topic)] = count;
    picker.selectedOptions[0].textContent = workName(topic) + waitingNote(topic);
    left.textContent = `รอตรวจ ${count} · ตรวจแล้ว ${graded.length}/${students.length} คน`;
    const points = graded.length ? mean(graded.map(total)) : 0;
    const percent = (points / fullScore) * 100;
    average.textContent = !graded.length ? 'ยังไม่มีคะแนน'
      : project ? `เฉลี่ยร้อยละ ${percent.toFixed(2)} · ${percent >= PASS_PERCENT ? 'ถึง' : 'ยังไม่ถึง'}เกณฑ์ ${PASS_PERCENT} (เฉพาะคนที่ตรวจแล้ว)`
        : `เฉลี่ย ${points.toFixed(1)} / ${fullScore}`;
    const { scrollTop } = list;
    const focused = [...list.children].indexOf(document.activeElement);
    list.replaceChildren(...students.map((s, i) => {
      const saving = saves.get(s.studentId);
      const state = saving ? (saving.error ? ['ยังไม่ได้บันทึก', 'p-lock'] : ['กำลังบันทึก', 'p-now'])
        : isGraded(s) ? [`${isWaiting(s) ? 'ฉบับใหม่ · ' : ''}${total(s)}/${fullScore}${pretest || s.stars === '' ? '' : ` · ${s.stars} ดาว`}`, isWaiting(s) ? 'p-now' : 'p-ok']
        : isWaiting(s) ? ['รอตรวจ', 'p-now'] : ['ยังไม่ส่ง', 'p-todo'];
      return el('button', { type: 'button', className: 'student' + (s === current ? ' on' : ''), onclick: () => go(s) }, `${i + 1} ${s.nickname || s.name}`, pill(state));
    }));
    list.scrollTop = scrollTop;
    list.children[focused]?.focus({ preventScroll: true }); // บันทึกเสร็จระหว่างครูใช้คีย์บอร์ดในรายชื่อ
  }

  // เลื่อนเฉพาะในรายชื่อ ให้เห็นคนที่กำลังตรวจ
  function scrollToCurrent() {
    const row = list.children[students.indexOf(current)];
    list.scrollTop = Math.min(row.offsetTop, Math.max(list.scrollTop, row.offsetTop + row.offsetHeight - list.clientHeight));
  }

  function go(student, note) {
    if (dirty && !confirm('คะแนนของคนนี้ยังไม่ได้บันทึก ไปคนอื่นเลยไหม')) return;
    dirty = false;
    current = student;
    showList();
    scrollToCurrent();
    showDetail(note);
    detail.querySelector('h2').focus(); // จอเล็กเลื่อนมาที่ชื่อคนนี้ และแป้นพิมพ์ทำต่อได้เลย
  }

  function nextWaiting() {
    const start = students.indexOf(current) + 1;
    return [...students.slice(start), ...students.slice(0, start - 1)].find(isWaiting);
  }

  function showDetail(note = '') {
    const s = current;
    shownAt = performance.now();
    const message = el('p', { className: 'message', role: 'status' });
    const skip = el('button', { className: 'btn', type: 'button', onclick: () => { const next = nextWaiting(); if (next) go(next); else message.textContent = 'ไม่มีคนอื่นที่รอตรวจแล้ว'; } }, 'ข้ามไปก่อน');
    const heading = el('div', {}, el('p', { role: 'status' }, note), el('h2', { tabIndex: -1 }, s.name), el('small', {}, s.versions.length ? `ส่งแล้ว ${s.versions.length} ฉบับ` : 'ยังไม่ส่งงาน'));
    if (!s.versions.length) {
      detail.replaceChildren(heading, isGraded(s) ? el('p', {}, `มีคะแนนจากหน้ากรอกคะแนนแล้ว ${total(s)}/${fullScore}`) : '',
        el('p', {}, 'ให้คะแนนได้เมื่อนักเรียนส่งงานแล้ว'), el('div', { className: 'row' }, skip), message);
      return;
    }

    const shownId = lastVersion(s).submissionId; // ฉบับที่ครูเห็นอยู่ คะแนนผูกกับฉบับนี้
    const draft = { score: s.score, levels: rubric.map((_, i) => s.levels[i] || 0), bonus: s.bonus, helpLevel: s.helpLevel };
    const result = el('p', { className: 'result' });
    const save = el('button', { className: 'btn btn-pink', type: 'button' }, 'บันทึกและคนถัดไป');
    const ready = () => (rubric.length ? !draft.levels.includes(0) : draft.score !== '');
    const refresh = () => {
      save.disabled = !ready();
      const points = rubric.length ? sum(draft.levels) : draft.score;
      result.textContent = !ready() ? (rubric.length ? 'ให้คะแนนให้ครบทั้ง 4 ด้าน' : 'เลือกคะแนน')
        : [`รวม ${points}/${fullScore}`, ...(project ? [`ร้อยละ ${((points / fullScore) * 100).toFixed(2)}`, points >= PASS_RUBRIC ? 'ผ่าน' : 'ยังไม่ผ่าน', `คะแนนเก็บ ${((points / fullScore) * 20).toFixed(2)}/20`] : []),
          ...(pretest ? [] : [`${starsFor(points, fullScore)} ดาว`])].join(' · ');
    };
    const pick = (change) => (value) => { change(value); dirty = true; refresh(); };

    const area = rubric.length
      ? el('div', { className: 'dimensions' }, ...rubric.map((d, i) => {
        const describe = (n) => (n ? d.levels[n - 1] : 'เลือกระดับ 1 ถึง 4');
        const text = el('small', {}, describe(draft.levels[i]));
        return el('div', { className: 'question stack' }, el('b', {}, `${i + 1} ${d.title}`), text,
          choiceButtons(LEVEL_NAMES.map((name, n) => [n + 1, `${n + 1} ${name}`]), draft.levels[i], pick((n) => { draft.levels[i] = n; text.textContent = describe(n); })));
      }))
      : choiceButtons(Array.from({ length: fullScore + 1 }, (_, n) => [n, String(n)]), draft.score, pick((n) => { draft.score = n; }));
    const memo = el('textarea', { rows: 2, maxLength: 500, value: s.note, placeholder: 'เช่น ต้องช่วยแนะนำตอนแก้บล็อกวนซ้ำ', oninput: () => { dirty = true; } });

    save.onclick = () => {
      if (performance.now() - shownAt < 500) return; // กดสองครั้งติดกัน ครั้งหลังต้องไม่บันทึกคนถัดไป
      const row = { studentId: s.studentId, submissionId: shownId, helpLevel: draft.helpLevel, note: memo.value.trim(), ...(rubric.length ? { levels: draft.levels } : { score: draft.score }), ...(pretest ? {} : { bonus: draft.bonus }) };
      Object.assign(s, { ...row, gradedId: shownId });
      dirty = false;
      newer = '';
      saves.add({ s, row });
      const next = nextWaiting();
      go(next || s, next ? '' : 'ให้คะแนนครบทุกคนที่ส่งแล้ว');
    };

    detail.replaceChildren(
      heading,
      el('div', { className: 'row' }, ...[...s.versions].reverse().map((v, i) => (v.hasFile
        ? downloadButton(v, s.studentId, i === 0 ? `ดาวน์โหลดฉบับล่าสุด (ฉบับที่ ${v.version})` : `ฉบับที่ ${v.version}`, i === 0 ? 'btn-blue' : '')
        : el('small', {}, `ฉบับที่ ${v.version} ไม่มีไฟล์ (ข้อมูลตัวอย่าง)`)))),
      area, result,
      pretest ? '' : el('div', {}, el('b', {}, 'ดาวโบนัสจากครู (สูงสุด 1 ดาวต่องาน)'), choiceButtons([[0, 'ไม่ให้'], [1, 'ให้ 1 ดาว']], draft.bonus, pick((n) => { draft.bonus = n; }))),
      el('div', {}, el('b', {}, 'ระดับความช่วยเหลือ'), choiceButtons(HELP_LEVELS, draft.helpLevel, pick((n) => { draft.helpLevel = n; }))),
      el('label', {}, 'บันทึกการสังเกตของครู (ไม่บังคับ)', memo),
      el('div', { className: 'row spread' }, skip, save), message);
    refresh();
  }

  box.replaceChildren(
    el('section', { className: 'panel row spread' }, picker, el('div', {}, left, ' ', average)),
    el('div', { className: 'row score-status grade-status' }, status, retry),
    el('div', { className: 'grade' }, list, detail));
  showStatus();
  showList();
  scrollToCurrent();
  showDetail();
});

function downloadButton({ submissionId, fileName }, studentId, text, color = '') {
  const message = el('small', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn ' + color, type: 'button', onclick: () => busy(button, message, 'กำลังโหลด...', async () => {
    const { data } = await callApi('submissionFile', { submissionId });
    const url = URL.createObjectURL(await (await fetch(data)).blob());
    el('a', { href: url, download: `${studentId}-${fileName}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }) }, text);
  return el('span', {}, button, message);
}
