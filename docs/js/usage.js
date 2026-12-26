// หน้าครู: สรุปการเข้าใช้และการดูวิดีโอรายคน (หน้าครูแสดงวันเวลาได้ หน้านักเรียนห้ามแสดง)

const DEVICE_NAMES = { computer: 'คอม', tablet: 'แท็บเล็ต', phone: 'มือถือ', '': 'ไม่ทราบ' };
const DATE_TIME = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
const showTime = (iso) => (iso ? DATE_TIME.format(new Date(iso)) : '-');
const minutes = (sec) => (sec / 60).toFixed(1);

function usagePage() {
  const page = el('div', { className: 'stack' }, el('p', { className: 'panel' }, 'กำลังเปิด...'));
  callApi('usage', { classId }).then(({ lessons, accesses, videos }) => {
    const detail = el('div', { className: 'stack' });
    const rows = roster.students.filter((s) => s.classIds.includes(classId)).map((student) => {
      const mine = accesses.filter((a) => a.studentId === student.studentId).reverse();
      const steps = lessons.filter((l) => l.studentId === student.studentId);
      const watched = videos.filter((v) => v.studentId === student.studentId);
      const open = () => {
        detail.replaceChildren(...studentUsage(student, steps, mine, watched));
        detail.scrollIntoView({ behavior: 'smooth' });
      };
      return [student.studentId, student.name, String(mine.length), showTime(mine[0]?.at), deviceSummary(mine),
        minutes(watched.reduce((sum, v) => sum + v.watchedSec, 0)), el('button', { className: 'btn', type: 'button', onclick: open }, 'ดู')];
    });
    page.replaceChildren(el('section', { className: 'panel stack' }, el('h3', {}, 'สรุปการเข้าใช้'),
      rows.length ? table(['รหัส', 'ชื่อ', 'เข้าใช้ (ครั้ง)', 'เข้าใช้ล่าสุด', 'อุปกรณ์', 'วิดีโอ (นาที)', ''], rows) : 'ยังไม่มีนักเรียนในห้องนี้'), detail);
  }).catch((err) => page.replaceChildren(el('p', { className: 'panel message' }, err.message)));
  return page;
}

function deviceSummary(accesses) {
  return Object.entries(DEVICE_NAMES)
    .map(([device, name]) => [name, accesses.filter((a) => a.device === device).length])
    .filter(([, count]) => count)
    .map(([name, count]) => `${name} ${count}`)
    .join(' · ') || '-';
}

function studentUsage(student, lessons, accesses, videos) {
  return [
    studentLessons(student, lessons),
    el('section', { className: 'panel stack' }, el('h3', {}, `การดูวิดีโอ: ${student.name}`),
      videos.length ? table(['เรื่อง', 'ดู (ครั้ง)', 'นาที', 'กรอข้าม', 'เริ่มดู', 'ดูจบรอบแรก', 'ดูล่าสุด'],
        videos.map((v) => [v.title, String(v.views), minutes(v.watchedSec), String(v.skipAttempts), showTime(v.firstAt), showTime(v.doneAt), showTime(v.lastAt)])) : 'ยังไม่ได้ดูวิดีโอ'),
    el('section', { className: 'panel stack' }, el('h3', {}, `วันเวลาที่เข้าใช้: ${student.name}`),
      accesses.length ? table(['วันเวลา', 'อุปกรณ์'], accesses.map((a) => [showTime(a.at), DEVICE_NAMES[a.device]])) : 'ยังไม่เคยเข้าใช้'),
  ];
}

// สถานะรายเรื่อง และปลดล็อกให้คนที่ติดจริง
function studentLessons(student, lessons, result = '') {
  const reason = el('input', { maxLength: 100, placeholder: 'เช่น ขาดเรียน' });
  const message = el('p', { className: 'message', role: 'status' }, result);
  const cell = (lesson) => {
    if (lesson.unlockReason) return 'ปลดล็อกแล้ว: ' + lesson.unlockReason;
    if (lesson.state !== 'locked') return '-';
    const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังปลดล็อก...', async () => {
      await saveApi('unlock', { studentId: student.studentId, topicId: lesson.topicId, reason: reason.value });
      Object.assign(lesson, { state: 'new', unlockReason: reason.value });
      section.replaceWith(studentLessons(student, lessons, `ปลดล็อก "${lesson.title}" ให้ ${student.name} แล้ว`));
    }) }, 'ปลดล็อก');
    return button;
  };
  const section = el('section', { className: 'panel stack' }, el('h3', {}, `บทเรียน: ${student.name}`),
    table(['เรื่อง', 'สถานะ', 'ปลดล็อก', 'ดาววิดีโอ', 'เปิดอ่านสรุป (ครั้ง)', 'เปิดครั้งแรก'],
      lessons.map((l) => [l.title, pill(STATES[l.state]), cell(l), String(l.videoStars), String(l.opens), showTime(l.openedAt)])),
    el('label', {}, 'เหตุผลที่ปลดล็อก (ต้องใส่ก่อนกดปลดล็อก)', reason), message);
  return section;
}
