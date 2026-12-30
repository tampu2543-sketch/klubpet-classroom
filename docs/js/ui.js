// ตัวช่วยสร้างหน้า ข้อความทุกอย่างใส่เป็นตัวหนังสือล้วน จึงไม่มีโค้ดแปลกปลอมแทรกได้

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// รูปวาดจากสัญลักษณ์ใน index.html ข้อความข้าง ๆ บอกความหมายอยู่แล้ว
function icon(name) {
  const holder = el('span', { className: 'icon' });
  holder.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  return holder;
}

function table(headers, rows) {
  return el('div', { className: 'table-wrap' }, el('table', {},
    el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', {}, h)))),
    el('tbody', {}, ...rows.map((cells) => el('tr', {}, ...cells.map((c) => el('td', {}, c)))))));
}

const SLOW_MS = 5000;

// รอนานแล้วบอกให้รู้ว่ายังทำอยู่ จะได้ไม่กดซ้ำหรือปิดหน้า
async function waitFor(work, message, text) {
  say(message, 'wait', text);
  const slow = setTimeout(() => say(message, 'wait', text + '\nยังทำอยู่ ถ้าเน็ตหลุดจะลองใหม่ให้เอง ไม่ต้องกดซ้ำ'), SLOW_MS);
  try {
    return await work();
  } finally {
    clearTimeout(slow);
  }
}

// state: wait กำลังรอ, next ยังต้องทำต่อ, bad ไม่สำเร็จ, ok สำเร็จ
function say(message, state, text) {
  message.dataset.state = state;
  message.replaceChildren(text);
}

const savedNote = (text) => el('span', { className: 'saved' }, '✓ ' + text);

// ปิดปุ่มระหว่างรอ และแสดงผลหรือข้อผิดพลาดในช่องข้อความ
async function busy(button, message, text, work) {
  const focused = document.activeElement === button;
  button.disabled = true;
  try {
    say(message, 'ok', (await waitFor(work, message, text)) || '');
  } catch (err) {
    say(message, 'bad', err.message);
  }
  button.disabled = false;
  if (focused && document.activeElement === document.body) button.focus({ preventScroll: true }); // ใช้คีย์บอร์ดต่อจากปุ่มเดิมได้
}

const filters = new Map(); // คำค้นและปุ่มกรองของแต่ละหน้า วาดใหม่หรือกลับมาหน้าเดิมแล้วยังอยู่

// ช่องค้นหาและปุ่มกรองของตารางนักเรียน people เรียงตรงกับแถว แต่ละปุ่มบอกจำนวนคน
function rowFilter(page, view, people, kinds) {
  const chosen = filters.get(page + classId) || { text: '', kind: 0 };
  filters.set(page + classId, chosen);
  const rows = [...view.querySelectorAll('tbody tr')];
  const none = el('p', { hidden: true, role: 'status' }, 'ไม่พบนักเรียน');
  const show = () => {
    const words = chosen.text.trim().toLowerCase();
    const check = kinds[chosen.kind][1];
    people.forEach((s, i) => { rows[i].hidden = !check(s) || ![s.studentId, s.username, s.name, s.nickname].join(' ').toLowerCase().includes(words); });
    none.hidden = rows.some((row) => !row.hidden);
  };
  const search = el('input', { type: 'search', placeholder: 'ค้นหาชื่อ ชื่อเล่น หรือรหัส', value: chosen.text, oninput: () => { chosen.text = search.value; show(); } });
  search.setAttribute('aria-label', 'ค้นหานักเรียน');
  const old = document.activeElement;
  if (old?.matches('.filter > input')) { // วาดใหม่ระหว่างพิมพ์ ให้พิมพ์ต่อที่เดิมได้
    const caret = [old.selectionStart, old.selectionEnd];
    queueMicrotask(() => { search.focus(); search.setSelectionRange(...caret); });
  }
  show();
  return el('div', { className: 'row filter' }, search,
    choiceButtons(kinds.map(([text, test], i) => [i, `${text} (${people.filter(test).length})`]), chosen.kind, (i) => { chosen.kind = i; show(); }), none);
}
