// เฉพาะระบบทดลอง: จำลองนักเรียน 35 คนกดส่งไฟล์ .sb3 พร้อมกันจริง แล้วตรวจว่าบันทึกครบ
const LOAD_FILE_BYTES = 300000;

function loadTestButton() {
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังเตรียมนักเรียนสมมติ 35 คน...', () => runLoadTest((text) => { message.textContent = text; })) }, 'ทดสอบ 35 คนส่งพร้อมกัน');
  return el('div', { className: 'rule stack' }, el('small', {}, 'เฉพาะระบบทดลอง: ใช้นักเรียนสมมติในห้องแยก ใช้เวลาราว 1–3 นาที อย่าปิดหน้านี้'), button, message);
}

async function runLoadTest(show) {
  const { classId: loadClass, topicId, missionId, tokens } = await saveApi('startLoadTest');
  const works = tokens.map((token) => {
    const bytes = crypto.getRandomValues(new Uint8Array(30000));
    const file = 'UEsDBAAA' + btoa(String.fromCharCode(...bytes)).repeat(Math.round(LOAD_FILE_BYTES / 30000));
    return { token, data: { missionId, requestId: crypto.randomUUID(), fileName: 'load.sb3', file } };
  });
  const started = performance.now();
  const times = [];
  const errors = [];
  const sendWork = async ({ token, data }) => {
    try {
      await callApi('submit', data, token);
      times.push((performance.now() - started) / 1000);
    } catch (err) {
      errors.push(err.message);
    }
    show(`กำลังส่งพร้อมกัน: สำเร็จ ${times.length}/35 ไม่สำเร็จ ${errors.length}`);
  };
  show('กำลังส่งพร้อมกัน 35 คน...');
  await Promise.all(works.map(sendWork));
  const slowest = Math.max(0, ...times).toFixed(0);
  const sent = times.length;

  show('กำลังส่งคำขอเดิมซ้ำ 10 คำขอ แล้วนับแถว...');
  await Promise.all(works.slice(0, 10).map(({ token, data }) => callApi('submit', data, token)));
  const { students } = await callApi('scores', { classId: loadClass, topicId });
  const saved = students.flatMap((s) => s.versions.map((v) => v.submissionId));
  const rows = works.filter((w) => saved.filter((id) => id === w.data.requestId).length === 1).length;
  const { data } = await callApi('submissionFile', { submissionId: works[34].data.requestId });
  const intact = data.split(',')[1] === works[34].data.file;
  return `ผลทดสอบ: ส่งสำเร็จ ${sent}/35 · คนช้าที่สุด ${slowest} วินาที · ในชีตมีคนละหนึ่งแถวพอดี ${rows}/35 (หลังส่งซ้ำ 10 คำขอ) · ไฟล์ที่เปิดกลับมา${intact ? 'ตรงกับที่ส่ง' : 'ไม่ตรงกับที่ส่ง'}${errors.length ? '\nข้อผิดพลาด: ' + [...new Set(errors)].join(', ') : ''}`;
}
