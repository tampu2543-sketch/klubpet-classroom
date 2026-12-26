// ล็อกอิน เมนู และการเปลี่ยนหน้า สิทธิ์จริงตรวจที่หลังบ้านทุกคำขอ หน้านี้แค่เลือกว่าจะแสดงอะไร

const soon = () => el('p', { className: 'panel' }, 'หน้านี้กำลังจัดทำ');

const MENUS = {
  student: [
    ['home', 'หน้าแรก', homePage],
    ['lessons', 'บทเรียน', lessonsPage],
    ['tests', 'แบบทดสอบ', testsPage],
  ],
  teacher: [
    ['teacher', 'ภาพรวมห้อง', overviewPage],
    ['grid', 'กรอกคะแนน', gridPage],
    ['grade', 'ตรวจชิ้นงาน', gradePage],
    ['student', 'รายคน', usagePage],
    ['export', 'ส่งออกข้อมูล', soon],
    ['manage', 'จัดการเรื่องเรียน', managePage],
    ['quizzes', 'แบบทดสอบ', testManagePage],
    ['rubric', 'เกณฑ์รูบริก', () => rubricPage()],
    ['students', 'นักเรียนและห้อง', studentsPage],
  ],
};

let user = null;
let roster = { classes: [], students: [] }; // ใช้เฉพาะหน้าครู
let classId = '';
let leavePage = () => {}; // หน้าที่มีงานค้างตั้งไว้ เพื่อบันทึกก่อนเปลี่ยนหน้า

function showLogin(message = '') {
  closePage();
  user = null;
  roster = { classes: [], students: [] };
  sessionStorage.removeItem(TOKEN_KEY);
  $('page').replaceChildren();
  $('app').hidden = true;
  $('login').hidden = false;
  $('login-message').textContent = message;
}

// ประมาณจากข้อมูลเบราว์เซอร์ แท็บเล็ตหลายรุ่นแจ้งตัวเป็นคอม จึงดูจอสัมผัสด้วย
function deviceType() {
  const agent = navigator.userAgent;
  if (/iPhone|iPod|Android.*Mobile/.test(agent)) return 'phone';
  if (/iPad|Android/.test(agent) || (/Macintosh|X11; Linux/.test(agent) && navigator.maxTouchPoints > 1)) return 'tablet';
  return 'computer';
}

async function login(action, data) {
  $('login-message').textContent = 'กำลังตรวจบัญชี...';
  try {
    const session = await saveApi(action, { ...data, device: deviceType() });
    sessionStorage.setItem(TOKEN_KEY, session.token);
    await openApp(session.user);
  } catch (err) {
    showLogin(err.message);
  }
}

async function openApp(profile) {
  user = profile;
  if (user.role === 'teacher') await loadRoster();
  $('login').hidden = true;
  $('app').hidden = false;
  $('login-message').textContent = '';
  $('user-name').textContent = user.role === 'teacher' ? 'คุณครู' : user.nickname || user.name;
  $('user-role').textContent = user.role === 'teacher' ? 'ผู้สอน' : 'นักเรียน';
  $('room-line').textContent = ['วิทยาการคำนวณ', ...(user.classes || [])].join(' · ');
  render();
}

async function loadRoster() {
  roster = await callApi('roster');
  if (!roster.classes.some((c) => c.classId === classId)) classId = roster.classes[0]?.classId || '';
}

function closePage() {
  leavePage();
  leavePage = () => {};
}

function logout() {
  closePage();
  callApi('logout').catch(() => {});
  google.accounts.id.disableAutoSelect();
  showLogin();
}

function render() {
  if (!user) return;
  closePage();
  const menu = MENUS[user.role];
  const [page, topicId] = location.hash.slice(1).split('/');
  const inLesson = page === 'lesson' && topicId; // หน้าเรียนอยู่ใต้เมนูบทเรียน ครูเปิดจากหน้าจัดการเรื่องเรียน
  const menuId = !inLesson ? page : user.role === 'teacher' ? 'manage' : 'lessons';
  const current = menu.find(([id]) => id === menuId) || menu[0];
  $('menu').replaceChildren(...menu.map(([id, label], i) => {
    const link = el('a', { href: '#' + id }, el('span', {}, String(i + 1)), label);
    if (id === current[0]) link.setAttribute('aria-current', 'page');
    return link;
  }));
  if (inLesson) $('page').replaceChildren(lessonPage(topicId));
  else $('page').replaceChildren(...(user.role === 'teacher' ? [classPicker(current[1])] : []), current[2]());
}

function classPicker(title) {
  const select = el('select', { onchange: () => { classId = select.value; render(); } },
    ...roster.classes.map((c) => el('option', { value: c.classId }, `${c.name} · ${c.subject}`)));
  select.value = classId;
  select.setAttribute('aria-label', 'เลือกห้อง');
  return el('div', { className: 'row spread' }, el('h2', {}, title),
    el('div', {}, roster.classes.length ? select : 'ยังไม่มีห้อง'));
}

// มือถือจำหน้าเก่าไว้ได้ 10 นาที จึงถามรุ่นล่าสุดทุกครั้งที่เปิด ถ้าไม่ตรงให้โหลดใหม่ (รุ่นละครั้ง กันโหลดวน)
async function updatePage() {
  const page = await fetch(location.href, { cache: 'reload' }).then((res) => (res.ok ? res.text() : ''), () => '');
  const latest = page.match(/data-version="(\w+)"/)?.[1];
  if (!latest || latest === document.documentElement.dataset.version || latest === sessionStorage.getItem('updated_to')) return;
  sessionStorage.setItem('updated_to', latest);
  location.reload();
}

async function start() {
  updatePage();
  $('env').hidden = ENV !== 'test';
  $('logout').addEventListener('click', logout);
  window.addEventListener('hashchange', render);
  $('password-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    login('loginPassword', { email: form.email.value, password: form.password.value });
    form.password.value = '';
  });
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: ({ credential }) => login('loginGoogle', { idToken: credential }) });

  if (sessionStorage.getItem(TOKEN_KEY)) {
    await callApi('whoami').then(openApp).catch((err) => showLogin(err.message));
  } else {
    showLogin();
  }
  google.accounts.id.renderButton($('google'), { size: 'large', theme: 'filled_blue', width: Math.min(400, $('google').clientWidth), text: 'signin_with', locale: 'th' });
}

window.addEventListener('load', start);
