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

// ช่องค้นหาและปุ่มกรองของตารางนักเรียน people เรียงตรงกับแถว แต่ละปุ่มบอกจำนวนคน
function rowFilter(view, people, kinds = []) {
  const rows = [...view.querySelectorAll('tbody tr')];
  const none = el('p', { hidden: true, role: 'status' }, 'ไม่พบนักเรียน');
  let check = () => true;
  const show = () => {
    const words = search.value.trim().toLowerCase();
    people.forEach((s, i) => { rows[i].hidden = !check(s) || ![s.studentId, s.username, s.name, s.nickname].join(' ').toLowerCase().includes(words); });
    none.hidden = rows.some((row) => !row.hidden);
  };
  const search = el('input', { type: 'search', placeholder: 'ค้นหาชื่อ ชื่อเล่น หรือรหัส', oninput: show });
  search.setAttribute('aria-label', 'ค้นหานักเรียน');
  return el('div', { className: 'row filter' }, search,
    kinds.length ? choiceButtons(kinds.map(([text, test]) => [test, `${text} (${people.filter(test).length})`]), kinds[0][1], (test) => { check = test; show(); }) : '', none);
}
