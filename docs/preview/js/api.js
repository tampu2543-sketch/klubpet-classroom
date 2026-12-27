// เรียกหลังบ้าน ถ้าเน็ตสะดุดหรือระบบแน่น จะรอแบบสุ่มเวลาแล้วส่งใหม่เอง
// คำขอที่บันทึกข้อมูลใช้ saveApi ซึ่งใส่รหัสคำขอให้ เพื่อไม่ให้บันทึกซ้ำ

const MAX_TRIES = 5;
const TOKEN_KEY = 'token_' + ENV;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function callApi(action, data = {}, token = sessionStorage.getItem(TOKEN_KEY)) {
  const body = JSON.stringify({ ...data, action, token });
  for (let tries = 1; ; tries++) {
    const reply = await send(body);
    if (reply.ok) return reply.data;
    if (reply.expired && token === sessionStorage.getItem(TOKEN_KEY)) showLogin(reply.error); // คำตอบที่มาช้าของคนก่อนต้องไม่พาคนใหม่ออก
    if (!reply.retry || tries === MAX_TRIES) throw Object.assign(new Error(reply.error), { retry: reply.retry });
    await wait(2 ** tries * 500 * (0.5 + Math.random()));
  }
}

const saveApi = (action, data, token) => callApi(action, { ...data, requestId: crypto.randomUUID() }, token);

async function send(body) {
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
    return await res.json();
  } catch {
    return { ok: false, retry: true, error: 'ติดต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' };
  }
}
