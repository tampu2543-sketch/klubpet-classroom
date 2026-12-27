// ล็อกอิน เมนู และการเปลี่ยนหน้า สิทธิ์จริงตรวจที่หลังบ้านทุกคำขอ หน้านี้แค่เลือกว่าจะแสดงอะไร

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
    ['export', 'ส่งออกข้อมูล', exportPage],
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
  lastReplies.clear();
  $('opening').hidden = true;
  sessionStorage.removeItem(TOKEN_KEY);
  $('page').replaceChildren();
  $('app').hidden = true;
  $('login').hidden = false;
  say($('login-message'), 'bad', message);
  showGoogleButton();
}

// ประมาณจากข้อมูลเบราว์เซอร์ แท็บเล็ตหลายรุ่นแจ้งตัวเป็นคอม จึงดูจอสัมผัสด้วย
function deviceType() {
  const agent = navigator.userAgent;
  if (/iPhone|iPod|Android.*Mobile/.test(agent)) return 'phone';
  if (/iPad|Android/.test(agent) || (/Macintosh|X11; Linux/.test(agent) && navigator.maxTouchPoints > 1)) return 'tablet';
  return 'computer';
}

async function login(action, data) {
  const button = $('password-form').querySelector('.btn');
  button.disabled = true;
  try {
    const session = await waitFor(() => saveApi(action, { ...data, device: deviceType() }), $('login-message'), 'กำลังตรวจบัญชี...');
    sessionStorage.setItem(TOKEN_KEY, session.token);
    openApp(session.user);
  } catch (err) {
    showLogin(err.message);
    if (action === 'loginPassword') $('password-form').password.focus();
  }
  button.disabled = false;
}

function openApp({ roster: list, ...profile }) {
  user = profile;
  if (list) setRoster(list);
  $('opening').hidden = true;
  $('login').hidden = true;
  $('app').hidden = false;
  $('app').dataset.role = user.role;
  $('login-message').textContent = '';
  $('user-name').textContent = user.role === 'teacher' ? 'คุณครู' : user.nickname || user.name;
  $('user-role').textContent = user.role === 'teacher' ? 'ผู้สอน' : 'นักเรียน';
  $('room-line').textContent = ['วิทยาการคำนวณ', ...(user.classes || [])].join(' · ');
  render();
}

function setRoster(list) {
  roster = list;
  if (!roster.classes.some((c) => c.classId === classId)) classId = roster.classes[0]?.classId || '';
}

function closePage() {
  leavePage();
  leavePage = () => {};
}

function logout() {
  closePage();
  callApi('logout').catch(() => {});
  if (googleReady) google.accounts.id.disableAutoSelect();
  history.replaceState(null, '', location.pathname + location.search); // คนต่อไปที่ใช้เครื่องนี้จะได้เริ่มที่หน้าแรก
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
    const link = el('a', { href: '#' + id }, user.role === 'student' ? icon(id) : el('span', {}, String(i + 1)), label);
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

let googleReady = false;

// โหลดปุ่มกูเกิลแยกต่างหาก ถ้าเน็ตช้าหรือโหลดไม่ได้ นักเรียนยังเข้าด้วยรหัสผ่านได้ทันที
function loadGoogle() {
  document.head.append(el('script', { src: 'https://accounts.google.com/gsi/client', onload: () => {
    google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: ({ credential }) => login('loginGoogle', { idToken: credential }) });
    googleReady = true;
    showGoogleButton();
  }, onerror: () => { $('google').textContent = 'เปิดปุ่มกูเกิลไม่ได้ ตรวจอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่'; } }));
}

function showGoogleButton() {
  if (!googleReady || $('login').hidden || $('google').childElementCount) return;
  google.accounts.id.renderButton($('google'), { size: 'large', theme: 'filled_blue', width: Math.min(400, $('google').clientWidth), text: 'signin_with', locale: 'th' });
}

// เน็ตสะดุดตอนเปิดหน้าใหม่ไม่ใช่การออกจากระบบ จึงให้ลองใหม่โดยไม่ต้องพิมพ์รหัสอีก
async function resume() {
  const note = $('opening');
  try {
    openApp(await waitFor(() => callApi('whoami'), note, 'กำลังเปิด...'));
  } catch (err) {
    if (!sessionStorage.getItem(TOKEN_KEY)) return; // หมดเวลาแล้ว callApi พาไปหน้าเข้าสู่ระบบให้
    say(note, 'bad', err.message);
    note.append(el('br'), el('button', { className: 'btn btn-pink', type: 'button', onclick: resume }, 'ลองใหม่'));
  }
}

function start() {
  updatePage();
  $('env').hidden = ENV !== 'test';
  $('logout').addEventListener('click', logout);
  window.addEventListener('hashchange', render);
  $('password-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    login('loginPassword', { email: form.email.value, password: form.password.value });
    form.password.value = '';
    showPassword(false);
  });
  const showPassword = (on) => {
    $('show-password').checked = on;
    $('password-form').password.type = on ? 'text' : 'password';
  };
  $('show-password').addEventListener('change', (event) => showPassword(event.target.checked));
  loadGoogle();
  if (sessionStorage.getItem(TOKEN_KEY)) resume();
  else showLogin();
}

window.addEventListener('load', start);
