// หน้าทดสอบเฟส 0: ล็อกอินกูเกิล เรียกหลังบ้าน ตรวจโฟลเดอร์ และทดสอบโหลด

const $ = (id) => document.getElementById(id);
const FOLDER_NAMES = { files_folder: 'โฟลเดอร์ไฟล์งาน', backup_folder: 'โฟลเดอร์สำรอง' };
const FOLDER_STATUS = {
  ok: '✓ ใช้ได้ และไม่ได้แชร์สาธารณะ',
  missing: 'ยังไม่ได้ใส่ลิงก์ในชีต Settings',
  shared: '✗ โฟลเดอร์นี้แชร์ผ่านลิงก์อยู่ ต้องปิดการแชร์',
  error: '✗ เปิดไม่ได้ ตรวจลิงก์อีกครั้ง',
};
const LOAD_SIZE = 35;

function showUser(user) {
  $('login').hidden = !!user;
  $('result').hidden = !user;
  $('teacher').hidden = user?.role !== 'teacher';
  if (user) $('who').textContent = `${user.email} เข้าระบบเป็น${user.role === 'teacher' ? 'ครู' : 'นักเรียน'}`;
}

async function onGoogleLogin({ credential }) {
  $('message').textContent = 'กำลังตรวจบัญชี...';
  try {
    const { token, user } = await callApi('loginGoogle', { idToken: credential });
    sessionStorage.setItem('token_' + ENV, token);
    $('message').textContent = '';
    showUser(user);
  } catch (err) {
    $('message').textContent = err.message;
  }
}

function logout() {
  sessionStorage.removeItem('token_' + ENV);
  google.accounts.id.disableAutoSelect();
  showUser(null);
}

async function runFolderCheck() {
  const folders = Object.values(await callApi('checkFolders')).filter((f) => f.key);
  return folders.map((f) => `${FOLDER_NAMES[f.key]}: ${FOLDER_STATUS[f.status]}`).join('\n');
}

async function runLoadTest() {
  const runId = crypto.randomUUID();
  const began = performance.now();
  const jobs = Array.from({ length: LOAD_SIZE }, (_, i) => callApi('loadTest', { requestId: `${runId}-${i}` }));
  const settled = await Promise.allSettled(jobs);
  const seconds = ((performance.now() - began) / 1000).toFixed(1);
  const done = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
  const { rows } = await callApi('loadTestCount', { runId });
  const overlap = Math.max(0, ...done.map((a) => done.filter((b) => b.start <= a.start && b.end >= a.start).length));
  return [
    rows === LOAD_SIZE && done.length === LOAD_SIZE ? '✓ ผ่าน' : '✗ ไม่ผ่าน',
    `ส่ง ${LOAD_SIZE} คำขอ สำเร็จ ${done.length} · บันทึกในชีต ${rows} แถว`,
    `ใช้เวลารวม ${seconds} วินาที · ทำงานซ้อนกันสูงสุด ${overlap} คำขอ`,
    `ต้องส่งซ้ำ ${done.filter((d) => d.tries > 1).length} คำขอ`,
  ].join('\n');
}

function bindTest(buttonId, outputId, run) {
  $(buttonId).addEventListener('click', async () => {
    $(buttonId).disabled = true;
    $(outputId).textContent = 'กำลังทดสอบ...';
    try {
      $(outputId).textContent = await run();
    } catch (err) {
      $(outputId).textContent = err.message;
    }
    $(buttonId).disabled = false;
  });
}

async function start() {
  $('env').hidden = ENV !== 'test';
  $('logout').addEventListener('click', logout);
  bindTest('folders', 'folders-out', runFolderCheck);
  bindTest('load', 'load-out', runLoadTest);

  if (!API_URL || !GOOGLE_CLIENT_ID) {
    $('message').textContent = 'ระบบยังไม่เปิดใช้งาน';
    return;
  }
  google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onGoogleLogin });
  google.accounts.id.renderButton($('google'), { size: 'large', width: 280, text: 'signin_with', locale: 'th' });

  if (sessionStorage.getItem('token_' + ENV)) {
    await callApi('whoami').then(showUser).catch(() => showUser(null));
  }
}

window.addEventListener('load', start);
