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

const savedNote = (text) => el('span', { className: 'saved' }, '✓ ' + text);

// ปิดปุ่มระหว่างรอ และแสดงผลหรือข้อผิดพลาดในช่องข้อความ
async function busy(button, message, text, work) {
  button.disabled = true;
  message.textContent = text;
  try {
    message.replaceChildren((await work()) || '');
  } catch (err) {
    message.textContent = err.message;
  }
  button.disabled = false;
}
