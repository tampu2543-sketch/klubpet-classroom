// หน้าครู: ข้อความรูบริก แก้ได้ก่อนให้คะแนนชิ้นแรก หลังจากนั้นล็อก

function rubricPage(note = '') {
  unsaved = () => false;
  return loadPage(async (page) => {
    const { version, locked, dimensions } = await callApi('rubric');
    const message = el('p', { className: 'message', role: 'status' }, note);
    const reload = (text) => page.replaceWith(rubricPage(text));
    const save = el('button', { className: 'btn btn-pink' }, 'บันทึกเป็นฉบับใหม่');
    const fields = dimensions.map((d, i) => {
      const title = el('input', { value: d.title, required: true, maxLength: 100 });
      const levels = d.levels.map((text) => el('textarea', { rows: 3, value: text, required: true, maxLength: 500 }));
      return { read: () => ({ title: title.value, levels: levels.map((l) => l.value) }),
        box: el('fieldset', { className: 'stack', disabled: locked }, el('label', {}, `ด้านที่ ${i + 1}`, title),
          el('div', { className: 'dimensions' }, ...[3, 2, 1, 0].map((n) => el('label', {}, `${LEVEL_NAMES[n]} (${n + 1})`, levels[n])))) };
    });
    const onsubmit = (event) => {
      event.preventDefault();
      busy(save, message, 'กำลังบันทึก...', async () => {
        const reply = await whileLocked(page, () => saveApi('saveRubric', { version, dimensions: fields.map((f) => f.read()) }));
        reload(reply.version === version ? 'ข้อความเหมือนเดิม จึงไม่สร้างฉบับใหม่' : savedNote(`บันทึกเป็นฉบับที่ ${reply.version} แล้ว`));
      });
    };
    page.replaceChildren(el('form', { className: 'panel stack', onsubmit, oninput: () => { unsaved = () => true; message.textContent = 'มีการแก้ที่ยังไม่ได้บันทึก'; } },
      el('div', { className: 'row spread' }, el('h3', {}, `เกณฑ์ฉบับที่ ${version}`), pill(locked ? ['ล็อกแล้ว', 'p-lock'] : ['แก้ได้', 'p-ok'])),
      el('p', { className: 'rule' }, locked ? 'ให้คะแนนด้วยเกณฑ์ฉบับนี้แล้ว จึงแก้ไม่ได้ เพื่อให้ชิ้นงานก่อนเรียนและโครงงานใช้เกณฑ์เดียวกัน'
        : 'แก้ได้จนกว่าจะให้คะแนนชิ้นแรก หลังจากนั้นระบบล็อก ฉบับที่ 1 ตรงกับตาราง 3.4 ของเล่ม ถ้าแก้ต้องแก้ในเล่มให้ตรงกัน'),
      ...fields.map((f) => f.box), el('div', { className: locked ? '' : 'save-bar' }, locked ? '' : save, message)),
    ENV === 'test' && locked ? unlockButton(reload) : '');
  });
}

function unlockButton(reload) {
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังปลดล็อก...', async () => {
    await saveApi('unlockTestRubric');
    reload('ปลดล็อกแล้ว ลองแก้ข้อความ แล้วให้คะแนนรูบริก เกณฑ์จะล็อกอีกครั้ง');
  }) }, 'ปลดล็อกเพื่อทดสอบ');
  return el('div', { className: 'rule stack' }, el('small', {}, 'เฉพาะระบบทดลอง: ระบบจริงไม่มีปุ่มนี้และปลดล็อกไม่ได้'), button, message);
}
