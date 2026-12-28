// หน้าครู: ส่งออกข้อมูลเป็นไฟล์ Excel และ CSV และดูสถานะการสำรองข้อมูล

// ข้อความที่ขึ้นต้นเหมือนสูตรใส่ ' นำหน้า โปรแกรมตารางจะได้ไม่รันเป็นสูตร
function csvCell(value) {
  const text = typeof value === 'string' && /^([=+@\t\r]|-(?!\d))/.test(value) ? `'${value}` : String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv({ header, rows }) {
  return '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function radios(name, options) {
  const inputs = options.map(([value, text], i) => [el('input', { type: 'radio', name, value, checked: i === 0 }), text]);
  return { value: () => inputs.find(([input]) => input.checked)[0].value, box: el('div', { className: 'row' }, ...inputs.map(([input, text]) => el('label', { className: 'check' }, input, ' ' + text))) };
}

function exportPage() {
  const room = roster.classes.find((c) => c.classId === classId);
  if (!room) return el('div', { className: 'stack' }, el('p', { className: 'panel' }, 'ยังไม่มีห้อง จึงยังส่งออกไม่ได้'), backupPanel());
  const names = radios('names', [['', 'รหัสวิจัยอย่างเดียว'], ['yes', 'ชื่อจริงกับรหัส']]);
  const rooms = radios('rooms', [[classId, `${room.name} เท่านั้น`], ['', 'ทุกห้อง']]);
  const message = el('p', { className: 'message', role: 'status' });
  const files = el('div', { className: 'stack' });
  const make = el('button', { className: 'btn btn-pink', type: 'button', onclick: () => busy(make, message, 'กำลังสร้างไฟล์...', async () => {
    const withNames = names.value() === 'yes';
    const label = rooms.value() ? room.name : 'ทุกห้อง';
    const { tables } = await callAfterSaves('exportData', { classId: rooms.value(), withNames });
    const suffix = `${label}${withNames ? ' มีชื่อ' : ''}`;
    files.replaceChildren(...(withNames ? [el('p', { className: 'rule' }, 'ไฟล์ชุดนี้มีชื่อเด็ก เก็บไว้กับครูเท่านั้น')] : []),
      el('div', { className: 'question stack' }, el('b', {}, 'ไฟล์ Excel จัดรูปแบบแล้ว'),
        el('small', {}, `รวม ${tables.length} ตารางไว้ในไฟล์เดียว แยกแท็บ เปิดได้ทั้ง Excel และ Google ชีต`),
        el('div', {}, el('button', { className: 'btn btn-blue', type: 'button', onclick: () => saveFile(toXlsx(tables, label), `ข้อมูลห้องเรียน ${suffix}.xlsx`) }, 'ดาวน์โหลดไฟล์ Excel'))),
      el('details', { className: 'question' }, el('summary', {}, 'ไฟล์ CSV แยกตาราง สำหรับโปรแกรมสถิติ'),
        table(['ตาราง', 'จำนวนแถว', ''], tables.map((t) => [t.name, String(t.rows.length),
          el('button', { className: 'btn', type: 'button', onclick: () => saveCsv(t, `${t.name} ${suffix}`) }, 'ดาวน์โหลด CSV')]))));
  }) }, 'สร้างไฟล์');
  const clear = () => files.replaceChildren(); // เปลี่ยนตัวเลือกแล้วต้องสร้างใหม่ ไฟล์จะได้ตรงกับที่เลือก

  return el('div', { className: 'stack' },
    el('section', { className: 'panel stack', onchange: clear }, el('h3', {}, 'ส่งออกข้อมูลสำหรับวิเคราะห์'),
      el('div', { className: 'stack step-box' }, el('b', {}, '1. ระบุตัวนักเรียนด้วย'), names.box, el('small', {}, 'ค่าเริ่มต้นคือรหัสวิจัย เช่น S01 เพื่อให้ไฟล์ไม่มีชื่อเด็ก')),
      el('div', { className: 'stack step-box' }, el('b', {}, '2. ห้อง'), rooms.box),
      el('div', { className: 'stack step-box' }, el('b', {}, '3. สร้างไฟล์แล้วดาวน์โหลด'), el('div', {}, make)), message, files,
      el('ul', { className: 'muted' }, el('li', {}, 'ช่องว่าง = ยังไม่มีข้อมูล ระบบไม่เติม 0 แทน'), el('li', {}, 'กลุ่มตัวอย่าง 1 = ใช่ 0 = ไม่ใช่'),
        el('li', {}, 'บันทึกการสังเกตและเหตุผลที่ปลดล็อกส่งออกตามที่ครูพิมพ์ ถ้าพิมพ์ชื่อเด็กไว้ ชื่อจะติดไปในไฟล์'))),
    backupPanel());
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name.replace(/[\\/:*?"<>|]/g, '-') }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function saveCsv(data, name) {
  saveFile(new Blob([toCsv(data)], { type: 'text/csv' }), name + '.csv');
}

const DAY_AND_HALF = 36 * 3600 * 1000;

function backupPanel() {
  const status = el('div', { className: 'stack' }, 'กำลังตรวจ...');
  const message = el('p', { className: 'message', role: 'status' });
  const show = ({ keepDays, count, latestAt, autoAt }) => {
    const working = autoAt && Date.now() - new Date(autoAt) < DAY_AND_HALF;
    status.replaceChildren(
      el('div', {}, pill(working ? ['สำรองอัตโนมัติทำงานปกติ', 'p-ok'] : ['ยังไม่มีการสำรองอัตโนมัติใน 36 ชั่วโมงที่ผ่านมา', 'p-lock'])),
      el('p', {}, `อัตโนมัติล่าสุด: ${showTime(autoAt)} · ล่าสุดทั้งหมด: ${showTime(latestAt)} · มี ${count} ฉบับ เก็บย้อนหลัง ${keepDays} วัน`));
  };
  const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังสำรอง อาจใช้เวลาราวหนึ่งนาที...', async () => {
    show(await callAfterSaves('backupNow'));
    return 'สำรองแล้ว';
  }) }, 'สำรองตอนนี้');
  callApi('backupStatus').then(show, (err) => { status.textContent = err.message; });
  return el('section', { className: 'panel stack' }, el('h3', {}, 'สำรองข้อมูล'), status, el('div', {}, button), message);
}
