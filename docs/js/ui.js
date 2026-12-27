// ตัวช่วยสร้างหน้า ข้อความทุกอย่างใส่เป็นตัวหนังสือล้วน จึงไม่มีโค้ดแปลกปลอมแทรกได้

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function table(headers, rows) {
  return el('div', { className: 'table-wrap' }, el('table', {},
    el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', {}, h)))),
    el('tbody', {}, ...rows.map((cells) => el('tr', {}, ...cells.map((c) => el('td', {}, c)))))));
}

const SLOW_MS = 8000;

// รอนานแล้วบอกให้รู้ว่ายังทำอยู่ จะได้ไม่กดซ้ำหรือปิดหน้า
async function waitFor(work, message, text) {
  say(message, 'wait', text);
  const slow = setTimeout(() => say(message, 'wait', text + '\nยังทำอยู่ รออีกนิด ไม่ต้องกดซ้ำ'), SLOW_MS);
  try {
    return await work();
  } finally {
    clearTimeout(slow);
  }
}

// state: wait กำลังรอ, bad ไม่สำเร็จ, ok สำเร็จ
function say(message, state, text) {
  message.dataset.state = state;
  message.textContent = text;
}

// ปิดปุ่มระหว่างรอ และแสดงข้อผิดพลาดในช่องข้อความ
async function busy(button, message, text, work) {
  button.disabled = true;
  try {
    say(message, 'ok', (await waitFor(work, message, text)) || '');
  } catch (err) {
    say(message, 'bad', err.message);
  }
  button.disabled = false;
}
