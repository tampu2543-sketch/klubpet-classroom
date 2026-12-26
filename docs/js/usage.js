// หน้าครู: สรุปการเข้าใช้และการดูวิดีโอรายคน (หน้าครูแสดงวันเวลาได้ หน้านักเรียนห้ามแสดง)

const DEVICE_NAMES = { computer: 'คอม', tablet: 'แท็บเล็ต', phone: 'มือถือ', '': 'ไม่ทราบ' };
const DATE_TIME = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
const showTime = (iso) => (iso ? DATE_TIME.format(new Date(iso)) : '-');
const minutes = (sec) => (sec / 60).toFixed(1);

function usagePage() {
  const page = el('div', { className: 'stack' }, el('p', { className: 'panel' }, 'กำลังเปิด...'));
  callApi('usage', { classId }).then(({ accesses, videos }) => {
    const detail = el('div', { className: 'stack' });
    const rows = roster.students.filter((s) => s.classIds.includes(classId)).map((student) => {
      const mine = accesses.filter((a) => a.studentId === student.studentId).reverse();
      const watched = videos.filter((v) => v.studentId === student.studentId);
      const open = () => {
        detail.replaceChildren(...studentUsage(student, mine, watched));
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

function studentUsage(student, accesses, videos) {
  return [
    el('section', { className: 'panel stack' }, el('h3', {}, `การดูวิดีโอ: ${student.name}`),
      videos.length ? table(['เรื่อง', 'ดู (ครั้ง)', 'นาที', 'กรอข้าม', 'เริ่มดู', 'ดูจบรอบแรก', 'ดูล่าสุด'],
        videos.map((v) => [v.title, String(v.views), minutes(v.watchedSec), String(v.skipAttempts), showTime(v.firstAt), showTime(v.doneAt), showTime(v.lastAt)])) : 'ยังไม่ได้ดูวิดีโอ'),
    el('section', { className: 'panel stack' }, el('h3', {}, `วันเวลาที่เข้าใช้: ${student.name}`),
      accesses.length ? table(['วันเวลา', 'อุปกรณ์'], accesses.map((a) => [showTime(a.at), DEVICE_NAMES[a.device]])) : 'ยังไม่เคยเข้าใช้'),
  ];
}
