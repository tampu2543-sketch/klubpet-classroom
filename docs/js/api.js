// เรียกหลังบ้าน ถ้าเน็ตสะดุดหรือระบบแน่น จะรอแบบสุ่มเวลาแล้วส่งใหม่เอง
// คำขอที่บันทึกข้อมูลใช้ saveApi ซึ่งใส่รหัสคำขอให้ เพื่อไม่ให้บันทึกซ้ำ

const MAX_TRIES = 5;
const TIMEOUT_MS = 90000; // เน็ตค้างเงียบโดยไม่แจ้งว่าหลุด เลยนี้แล้วถือว่าหลุดและส่งใหม่
const SLOWEST_BYTES_PER_MS = 30; // ไฟล์ใหญ่บนเน็ตช้าได้เวลาเพิ่มตามขนาด
const TOKEN_KEY = 'token_' + ENV;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// แท็บเล็ตรุ่นเก่าไม่มีคำสั่งนี้ ถ้าไม่เติมให้จะล็อกอินและส่งงานไม่ได้
if (!crypto.randomUUID) crypto.randomUUID = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');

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
  const stuck = new AbortController();
  const timer = setTimeout(() => stuck.abort(), TIMEOUT_MS + body.length / SLOWEST_BYTES_PER_MS);
  try {
    const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, signal: stuck.signal });
    return await res.json();
  } catch {
    return { ok: false, retry: true, error: 'ติดต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่' };
  } finally {
    clearTimeout(timer);
  }
}
