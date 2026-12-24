// เรียกหลังบ้าน ถ้าเน็ตสะดุดหรือระบบแน่น จะรอแบบสุ่มเวลาแล้วส่งใหม่เอง
// คำขอที่บันทึกข้อมูลต้องมี requestId เพื่อไม่ให้บันทึกซ้ำ

const MAX_TRIES = 5;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callApi(action, data = {}) {
  const body = JSON.stringify({ ...data, action, token: sessionStorage.getItem('token_' + ENV) });
  for (let tries = 1; ; tries++) {
    const reply = await send(body);
    if (reply.ok) return { ...reply.data, tries };
    if (!reply.retry || tries === MAX_TRIES) throw new Error(reply.error);
    await wait(2 ** tries * 500 * (0.5 + Math.random()));
  }
}

async function send(body) {
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
    return await res.json();
  } catch {
    return { ok: false, retry: true, error: 'ติดต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' };
  }
}
