// ภาพรวมห้องของครู: ค่าเฉลี่ย E1 และ E2 แยกกัน และใครค้างอยู่เรื่องไหน

const E2_FULL = 16;

// คะแนนที่ยังไม่มีไม่นับเป็น 0 ค่าเฉลี่ย E1 จึงใช้เฉพาะคนที่มีคะแนนครบทุกตอน
function classSummary(topics, students) {
  const sample = students.filter((s) => s.inSample);
  const counted = sample.length ? sample : students; // เด็กที่ทดลองใช้ไม่อยู่ในกลุ่มตัวอย่าง
  const fullScore = sum(topics.filter((t) => !isTask(t)).map((t) => t.fullScore));
  const average = (list, percent) => ({ scored: list.length, total: counted.length, percent: list.length ? mean(list.map(percent)) : null });
  const withE1 = counted.filter((s) => !s.scores.includes(''));
  const withE2 = counted.filter((s) => s.project !== '');
  return {
    onlySample: sample.length > 0 && sample.length < students.length,
    fullScore,
    e1: average(withE1, (s) => (sum(s.scores) / fullScore) * 100),
    e2: average(withE2, (s) => (s.project / E2_FULL) * 100),
    passed: withE2.filter((s) => s.project >= PASS_RUBRIC).length,
  };
}

// เรื่องแรกที่เปิดแล้วแต่ยังไม่จบ และสิ่งที่ยังขาด
function stuckAt(topics, student) {
  const i = student.topics.findIndex((t) => t.state === 'learning');
  if (i < 0) return '';
  const missing = !student.topics[i].learned ? (topics[i].hasVideo ? 'ดูวิดีโอยังไม่ครบ' : 'ยังไม่กดเข้าใจแล้ว') : 'ยังไม่ส่งงาน';
  return `${isTask(topics[i]) ? topics[i].title : 'ตอน ' + topics[i].sort}: ${missing}`;
}

const notStarted = (student) => student.topics.every((t) => ['new', 'locked', 'draft'].includes(t.state));

// ตำแหน่งของคนที่ไม่ได้ค้าง: ยังไม่เริ่มเลย กำลังจะขึ้นเรื่องใหม่ หรือจบครบแล้ว
function restingAt(topics, student) {
  if (notStarted(student)) return 'ยังไม่เริ่มเรียน';
  const i = student.topics.findIndex((t) => t.state === 'new');
  return i < 0 ? 'จบทุกเรื่องที่เปิดแล้ว' : `ต่อไป ${isTask(topics[i]) ? topics[i].title : 'ตอน ' + topics[i].sort}`;
}

function overviewPage() {
  if (!classStudents().length) return noStudents();
  return loadPage((page) => showLatest('overview', { classId }, ({ topics, students, waiting = [] }) => {
    const { onlySample, fullScore, e1, e2, passed } = classSummary(topics, students);
    const people = (check) => `${students.filter(check).length} จาก ${students.length} คน`;
    const allOpened = (check) => (s) => {
      const parts = s.topics.filter((t, i) => t.state !== 'draft' && check.of(topics[i]));
      return parts.length > 0 && parts.every(check.ok);
    };
    const stat = (label, value, ...more) => el('div', { className: 'panel' }, el('small', {}, label), el('b', {}, value), ...more);
    const averageStat = (label, { scored, total, percent }, unit) => stat(label, percent === null ? 'ยังไม่มีคะแนน' : `ร้อยละ ${percent.toFixed(2)}`,
      percent === null ? '' : pill(scored < total ? ['คะแนนยังไม่ครบทุกคน', 'p-todo'] : percent >= PASS_PERCENT ? [`ถึงเกณฑ์ ${PASS_PERCENT}`, 'p-ok'] : [`ยังไม่ถึงเกณฑ์ ${PASS_PERCENT}`, 'p-lock']),
      el('small', {}, ` คิดจาก ${scored}/${total} คนที่มี${unit}`));

    const names = new Map(classStudents().map((s) => [s.studentId, s]));
    const cells = (s) => el('div', { className: 'cells' }, ...s.topics.map((t, i) => {
      const [color, text] = t.learned ? ['p-ok', topics[i].hasVideo ? 'ดูจบรอบแรกแล้ว' : 'อ่านแล้ว'] : t.state === 'learning' ? ['p-learning', 'กำลังเรียน'] : ['', t.state === 'draft' ? 'ยังไม่เผยแพร่' : 'ยังไม่เริ่ม'];
      const cell = el('span', { className: color, title: `${topics[i].title}: ${text}` }, badge(topics[i]));
      cell.setAttribute('role', 'img');
      cell.setAttribute('aria-label', cell.title);
      return cell;
    }));
    const e1Text = (s) => {
      const points = s.scores.filter((score) => score !== '');
      return !points.length ? '-' : `${sum(points)}${points.length < s.scores.length ? ` (มี ${points.length}/${s.scores.length} ตอน)` : ''}`;
    };
    const total = sum(waiting);
    const view = table(['นักเรียน', 'ความคืบหน้า', 'อยู่ที่', 'นาทีดูรวม', 'ดูซ้ำ', `E1 (${fullScore})`, `โครงงาน (${E2_FULL})`],
      students.map((s) => [el('a', { href: '#student/' + s.studentId, className: 'name-link' }, names.get(s.studentId).name + (onlySample && !s.inSample ? ' *' : ''), el('small', {}, s.studentId)), cells(s),
        stuckAt(topics, s) ? el('b', {}, stuckAt(topics, s)) : el('small', {}, restingAt(topics, s)), minutes(s.watchedSec), String(s.repeats), e1Text(s),
        s.project === '' ? '-' : `${s.project} ${s.project >= PASS_RUBRIC ? 'ผ่าน' : 'ยังไม่ผ่าน'}`]));
    view.classList.add('wide-names');
    page.replaceChildren(
      el('div', { className: 'panel row waiting' }, el('b', {}, total ? `มีชิ้นงานรอตรวจ ${total} ชิ้น` : '✓ ไม่มีชิ้นงานค้างตรวจ'),
        ...topics.flatMap((t, i) => (waiting[i] ? [linkButton('#grade/' + t.topicId, `ตรวจ${isTask(t) ? t.title : 'ตอน ' + t.sort} (${waiting[i]})`, 'btn-blue')] : []))),
      el('div', { className: 'stats' },
        stat('ดูวิดีโอที่เปิดแล้วครบรอบแรก', people(allOpened({ of: (t) => t.hasVideo, ok: (t) => t.learned }))),
        stat('ค้างอยู่ที่เรื่องไหนสักเรื่อง', people((s) => stuckAt(topics, s))),
        stat('ส่งชิ้นงานฝึกปฏิบัติที่เปิดแล้วครบ', people(allOpened({ of: (t) => t.kind === 'practice', ok: (t) => t.sent })))),
      el('div', { className: 'stats' },
        averageStat('E1 ค่าเฉลี่ยห้อง', e1, 'คะแนนครบทุกตอน'),
        averageStat('E2 ค่าเฉลี่ยห้อง', e2, 'คะแนนโครงงาน'),
        stat(`ได้ ${PASS_RUBRIC}/${E2_FULL} ขึ้นไป (ครูดู ไม่ใช้ในวิจัย)`, `${passed} จาก ${e2.scored} คน`)),
      onlySample ? el('small', {}, 'ค่าเฉลี่ยและจำนวนคนผ่านคิดเฉพาะกลุ่มตัวอย่าง (* = อยู่นอกกลุ่มตัวอย่าง)') : '',
      rowFilter('teacher', view, students.map((s) => ({ ...names.get(s.studentId), stuck: !!stuckAt(topics, s), idle: notStarted(s) })),
        [['ทุกคน', () => true], ['ค้างอยู่', (s) => s.stuck], ['ยังไม่เริ่มเรียน', (s) => s.idle]]),
      el('p', { className: 'muted' }, 'เขียว = ดูวิดีโอจบรอบแรกหรืออ่านแล้ว · น้ำเงิน = กำลังเรียน · ขาว = ยังไม่เริ่ม · ก = ชิ้นงานก่อนเรียน · ★ = โครงงาน'),
      view);
  }));
}
