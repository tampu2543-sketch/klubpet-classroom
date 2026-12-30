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
let unsaved = () => false; // หน้าที่ต้องกดบันทึกเองตั้งไว้: true หรือข้อความ = ถามก่อนทิ้ง, 'auto' = หน้านั้นบันทึกให้เองตอนออก
let shownHash = '';

// ถามครั้งเดียว ตอบว่าออกแล้วถือว่าทิ้งงานที่ค้าง
function canLeave() {
  const left = unsaved();
  const question = left === true ? 'มีงานที่ยังไม่ได้บันทึก ถ้าออกตอนนี้จะหายไป' : left;
  if (left && left !== 'auto' && !confirm(question + '\n\nกดตกลงเพื่อออก หรือกดยกเลิกเพื่ออยู่หน้านี้ต่อ')) return false;
  unsaved = () => false;
  return true;
}

function changePage() {
  if (canLeave()) {
    render();
    scrollTo(0, 0);
  } else history.replaceState(null, '', location.pathname + location.search + shownHash);
}

// คนต่อไปที่ล็อกอินต้องไม่เห็นของคนก่อนหน้า
function forgetUser() {
  user = null;
  roster = { classes: [], students: [] };
  lastReplies.clear();
  filters.clear();
  forgetStudentsPage();
}

function showLogin(message = '') {
  $('opening').hidden = true;
  sessionStorage.removeItem(TOKEN_KEY);
  $('app').hidden = true;
  $('login').hidden = false;
  showGoogleButton();
  const keep = user?.role !== 'student' && unsaved(); // หมดเวลาระหว่างพิมพ์ เก็บหน้าไว้ให้ครูคนเดิมกลับมาบันทึก
  say($('login-message'), 'bad', message + (keep ? '\nงานที่คุณครูทำค้างไว้ยังอยู่ ให้คุณครูล็อกอินก่อน แล้วกดบันทึกอีกครั้ง' : ''));
  if (keep) return;
  unsaved = () => false;
  closePage();
  forgetUser();
  $('page').replaceChildren();
}

// ประมาณจากข้อมูลเบราว์เซอร์ แท็บเล็ตหลายรุ่นแจ้งตัวเป็นคอม จึงดูจอสัมผัสด้วย
function deviceType() {
  const agent = navigator.userAgent;
  if (/iPhone|iPod|Android.*Mobile/.test(agent)) return 'phone';
  if (/iPad|Android/.test(agent) || (/Macintosh|X11; Linux/.test(agent) && navigator.maxTouchPoints > 1)) return 'tablet';
  return 'computer';
}

function clearPassword() {
  $('password-form').password.value = '';
  if ($('show-password').checked) $('show-password').click();
}

async function login(action, data) {
  const button = $('password-form').querySelector('.btn');
  button.disabled = true;
  try {
    const session = await waitFor(() => saveApi(action, { ...data, device: deviceType() }), $('login-message'), 'กำลังตรวจบัญชี...');
    sessionStorage.setItem(TOKEN_KEY, session.token);
    clearPassword();
    openApp(session.user);
  } catch (err) {
    if (!err.retry) clearPassword(); // เน็ตหลุดไม่ต้องพิมพ์รหัสใหม่
    showLogin(err.message);
    if (action === 'loginPassword') $('password-form').password.focus();
    $('login-message').scrollIntoView({ block: 'nearest' }); // จอเตี้ยต้องเห็นข้อความด้วย
  }
  button.disabled = false;
}

function openApp({ roster: list, ...profile }) {
  const keepPage = unsaved() && user?.role === 'teacher' && profile.role === 'teacher';
  if (!keepPage) forgetUser();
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
  if (!keepPage) render();
}

function setRoster(list) {
  roster = list;
  if (!roster.classes.some((c) => c.classId === classId)) classId = roster.classes[0]?.classId || '';
}

function closePage() {
  leavePage();
  leavePage = () => {};
}

// คะแนนที่กำลังบันทึกต้องรู้ผลก่อนออก ถ้าไม่สำเร็จคุณครูต้องเป็นคนเห็น ไม่ใช่คนที่ล็อกอินต่อ
async function finishSaves(button) {
  const text = button.textContent;
  button.disabled = true;
  button.textContent = 'กำลังบันทึก...';
  while (unsaved() === 'auto') await wait(200);
  await scoreSaves;
  button.textContent = text;
  button.disabled = false;
}

async function logout() {
  if (user?.role === 'teacher') await finishSaves($('logout'));
  if (!canLeave()) return;
  const token = sessionStorage.getItem(TOKEN_KEY);
  closePage();
  if (googleReady) google.accounts.id.disableAutoSelect();
  history.replaceState(null, '', location.pathname + location.search); // คนต่อไปที่ใช้เครื่องนี้จะได้เริ่มที่หน้าแรก
  $('password-form').email.value = '';
  showLogin();
  await scoreSaves; // คะแนนที่กำลังบันทึกยังต้องใช้เซสชันนี้
  callApi('logout', {}, token).catch(() => {});
}

function render() {
  if (!user) return;
  closePage();
  unsaved = () => false;
  shownHash = location.hash;
  const menu = MENUS[user.role];
  const [page, topicId] = location.hash.slice(1).split('/');
  const inLesson = page === 'lesson' && topicId; // หน้าเรียนอยู่ใต้เมนูบทเรียน ครูเปิดจากหน้าจัดการเรื่องเรียน
  const menuId = !inLesson ? page : user.role === 'teacher' ? 'manage' : 'lessons';
  const current = menu.find(([id]) => id === menuId) || menu[0];
  $('menu').replaceChildren(...menu.map(([id, label], i) => {
    const link = el('a', { href: '#' + id, onclick: () => { if (location.hash === '#' + id) changePage(); } }, user.role === 'student' ? icon(id) : el('span', {}, String(i + 1)), label);
    if (id === current[0]) link.setAttribute('aria-current', 'page');
    return link;
  }));
  if (inLesson) $('page').replaceChildren(lessonPage(topicId));
  else $('page').replaceChildren(...(user.role === 'teacher' ? [classPicker(current[1], ['manage', 'rubric'].includes(current[0]))] : []), current[2]());
}

function classPicker(title, forAllClasses) {
  if (forAllClasses) return el('div', { className: 'row spread' }, el('h2', {}, title), el('span', { className: 'muted' }, 'ใช้ร่วมกันทุกห้อง'));
  const select = el('select', { onchange: () => {
    if (!canLeave()) { select.value = classId; return; }
    classId = select.value;
    render();
  } },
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
    note.append(el('br'), el('button', { className: 'btn btn-pink', type: 'button', onclick: resume }, 'ลองใหม่'),
      el('br'), el('button', { className: 'btn quiet', type: 'button', onclick: logout }, 'ออกจากระบบ'));
  }
}

function start() {
  updatePage();
  $('env').hidden = ENV !== 'test';
  $('logout').addEventListener('click', logout);
  window.addEventListener('hashchange', changePage);
  window.addEventListener('beforeunload', (event) => { if (unsaved()) event.preventDefault(); });
  $('password-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    login('loginPassword', { email: form.email.value, password: form.password.value });
  });
  $('show-password').addEventListener('change', (event) => { $('password-form').password.type = event.target.checked ? 'text' : 'password'; });
  loadGoogle();
  if (sessionStorage.getItem(TOKEN_KEY)) resume();
  else showLogin();
}

window.addEventListener('load', start);
