// โปรเจกต์ Scratch ของแต่ละเรื่อง ค่าเป็นรหัสโปรเจกต์ หรือ 'editor' คือหน้า Scratch เปล่า

const scratchUrl = (id) => `https://scratch.mit.edu/projects/${id}/`;

function scratchId(link) {
  if (!link.trim()) return '';
  const id = link.trim().match(/^(?:https?:\/\/)?scratch\.mit\.edu\/projects\/(\d+|editor)(?![\w-])/)?.[1];
  if (!id) throw new Error('ลิงก์ Scratch ไม่ถูกต้อง ต้องเป็นลิงก์ที่ขึ้นต้นด้วย https://scratch.mit.edu/projects/');
  return id;
}

function scratchBox(id) {
  if (!id) return '';
  const blank = id === 'editor';
  const embed = () => {
    const screen = el('div', { className: 'scratch-screen' });
    screen.append(el('iframe', { src: scratchUrl(id) + 'embed', title: 'ตัวอย่างชิ้นงาน Scratch', allowFullscreen: true }));
    return screen;
  };
  return el('section', { className: 'panel stack' }, el('h3', {}, blank ? 'ทำงานใน Scratch' : 'ตัวอย่างใน Scratch'),
    ...(blank ? [] : [el('p', { className: 'muted' }, 'กดธงเขียวเพื่อดูตัวอย่าง'), embed()]),
    el('div', {}, el('a', { className: 'btn btn-blue', href: scratchUrl(id) + (blank ? '' : 'editor/'), target: '_blank', rel: 'noopener' }, 'เปิดใน Scratch')),
    el('div', { className: 'rule' }, el('ol', {}, ...['ทำงานใน Scratch ซึ่งเปิดเป็นแท็บใหม่', 'ทำเสร็จแล้วกดเมนู "ไฟล์" เลือก "บันทึกลงคอมพิวเตอร์"', 'กลับมาที่หน้านี้ แล้วส่งไฟล์'].map((step) => el('li', {}, step))),
      el('p', {}, el('b', {}, 'ถ้าปิดแท็บก่อนบันทึก งานจะหาย'))));
}
