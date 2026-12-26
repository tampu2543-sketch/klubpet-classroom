// หน้าครู: จัดการเรื่องเรียน ชื่อ สรุป ภาพ วิดีโอ และคะแนนเต็ม ส่วนภารกิจอยู่ใน mission-edit.js

const E1_FULL = 80;

function youtubeId(link) {
  return link.trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/)?.[1] || '';
}

let editing = 'T1'; // จำเรื่องที่แก้ล่าสุดไว้ เผื่อกลับจากหน้าดูตัวอย่าง

function managePage() {
  return loadPage(async (page) => {
    let topics = await callApi('topics');
    const show = (topicId, latest = topics) => {
      if (!page.isConnected) return;
      topics = latest;
      closePage();
      editing = topicId;
      const total = sum(topics.filter((t) => !isTask(t)).map((t) => t.fullScore));
      const list = el('section', { className: 'panel stack' }, el('h3', {}, UNIT_TITLE),
        el('small', {}, 'เรียนตามลำดับ เรื่องถัดไปเปิดเมื่อเรื่องก่อนหน้าจบ'),
        ...topics.map((t) => el('button', { type: 'button', className: 'topic-row' + (t.topicId === topicId ? ' on' : ''), onclick: () => show(t.topicId) },
          el('span', {}, `${badge(t)} ${t.title}`), pill(t.published ? ['เผยแพร่แล้ว', 'p-ok'] : ['ฉบับร่าง', 'p-todo']))),
        el('p', { className: total === E1_FULL ? 'muted' : 'message' }, `คะแนนเต็มตอน 1–6 รวม ${total}${total === E1_FULL ? '' : ` (ควรรวมได้ ${E1_FULL})`}`),
        ...(ENV === 'test' ? [sampleButton(show), loadTestButton()] : []));
      page.replaceChildren(el('div', { className: 'manage' }, list, topicEditor(topics.find((t) => t.topicId === topicId), show)));
    };
    show(editing);
  });
}

function sampleButton(show) {
  const message = el('p', { className: 'message', role: 'status' });
  const button = el('button', { className: 'btn', type: 'button', onclick: () => busy(button, message, 'กำลังใส่ รอประมาณครึ่งนาที...', async () => {
    await saveApi('fillSampleLessons');
    show(editing, await callApi('topics'));
  }) }, 'ใส่เนื้อหาตัวอย่าง');
  return el('div', { className: 'rule stack' }, el('small', {}, 'เฉพาะระบบทดลอง: ใส่สรุป ภาพ คลิป และภารกิจตัวอย่างในชิ้นงานก่อนเรียนและตอน 1–3 แทนของเดิม'), button, message);
}

function topicEditor(topic, show) {
  const task = isTask(topic);
  const title = el('input', { value: topic.title, required: true, maxLength: 100 });
  const summary = el('textarea', { value: topic.summary, rows: 4, maxLength: 1000 });
  const fullScore = el('input', { type: 'number', min: 1, max: 100, value: topic.fullScore, required: true });
  const size = el('select', {}, ...[[320, 'เล็ก 320'], [480, 'กลาง 480'], [640, 'ใหญ่ 640']].map(([value, text]) => el('option', { value }, text)));
  size.value = topic.imageSize;
  const hasVideo = el('select', {}, el('option', { value: 'yes' }, 'มีวิดีโอ'), el('option', { value: 'no' }, 'ไม่มีวิดีโอ'));
  hasVideo.value = topic.hasVideo ? 'yes' : 'no';
  const clips = clipEditor(topic.videos, () => changed());
  const missions = missionEditor(topic, () => changed());
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  const picture = el('div', {}, topic.imageId ? topicImage(topic) : el('p', { className: 'muted' }, 'ยังไม่มีภาพ'));
  const message = el('p', { className: 'message', role: 'status' });
  const save = el('button', { className: 'btn btn-pink' }, 'บันทึก');
  let image = '';
  let confirmed = false;

  function changed() {
    confirmed = false;
    save.textContent = 'บันทึก';
    message.textContent = 'มีการแก้ที่ยังไม่ได้บันทึก';
    clips.box.hidden = hasVideo.value === 'no';
  }
  clips.box.hidden = !topic.hasVideo;

  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    try {
      image = await shrinkImage(file.files[0]);
      const img = el('img', { src: image, alt: 'ภาพใหม่' });
      picture.replaceChildren(el('div', { className: 'figure' }, img));
      resize();
    } catch {
      image = '';
      message.textContent = 'เปิดไฟล์รูปนี้ไม่ได้';
    }
  });

  function resize() {
    const img = picture.querySelector('img');
    if (img) img.style.width = size.value + 'px';
  }
  size.addEventListener('change', resize);

  function submit(event) {
    event.preventDefault();
    busy(save, message, 'กำลังบันทึก...', async () => {
      const reply = await saveApi('saveTopic', {
        topicId: topic.topicId, title: title.value, summary: summary.value, imageSize: Number(size.value), fullScore: Number(fullScore.value),
        hasVideo: hasVideo.value === 'yes', videos: clips.list, missions: missions.read(), image, confirmed,
      });
      if (reply.learners) {
        confirmed = true;
        save.textContent = 'ยืนยันการเปลี่ยน';
        return `มีนักเรียนเรียนหรือส่งงานเรื่องนี้แล้ว ${reply.learners} คน ถ้าเปลี่ยนวิดีโอหรือภารกิจ นักเรียนจะได้เรียนไม่เหมือนกัน งานและคำตอบเดิมยังเก็บไว้ กดยืนยันถ้าต้องการเปลี่ยน`;
      }
      show(topic.topicId, reply.topics);
    });
  }

  return el('form', { className: 'panel stack', onsubmit: submit, oninput: changed },
    el('div', { className: 'row spread' }, el('h2', {}, task ? topic.title : `ตอนที่ ${topic.sort}`), pill(topic.published ? ['เผยแพร่แล้ว', 'p-ok'] : ['ฉบับร่าง', 'p-todo'])),
    el('label', {}, 'ชื่อเรื่อง', title),
    task ? '' : el('label', {}, 'คะแนนเต็มของตอนนี้', fullScore),
    task ? '' : el('label', {}, 'สรุปสั้น ๆ', summary),
    el('div', { className: 'row' }, el('label', {}, task ? 'อินโฟกราฟิกโจทย์' : 'อินโฟกราฟิก', file), el('label', {}, 'ขนาดภาพ', size)), picture,
    el('label', {}, 'วิดีโอของเรื่องนี้', hasVideo), clips.box, missions.box,
    topic.published ? '' : el('p', { className: 'rule' }, `ฉบับร่าง นักเรียนยังไม่เห็น เมื่อบันทึก${task ? 'ภาพโจทย์' : 'สรุปหรือภาพ'}และวิดีโอครบแล้ว จะเผยแพร่ให้เอง`),
    message, el('div', { className: 'row' }, save, linkButton('#lesson/' + topic.topicId, 'ดูหน้าที่นักเรียนเห็น', '')));
}

// รายการคลิป เพิ่ม ลบ และเลื่อนลำดับ ความยาวอ่านจากยูทูบ
function clipEditor(videos, changed) {
  const list = videos.map((v) => ({ ...v }));
  const rows = el('div', { className: 'stack' });
  const link = el('input', { placeholder: 'https://youtu.be/...' });
  const screen = el('div', { className: 'screen', hidden: true });
  const message = el('p', { className: 'message', role: 'status' });
  const add = el('button', { className: 'btn btn-blue', type: 'button', onclick: () => busy(add, message, 'กำลังตรวจคลิป ถ้าคลิปไม่เล่นเอง ให้กดเล่น', async () => {
    const id = youtubeId(link.value);
    if (!id) throw new Error('ลิงก์นี้ไม่ใช่ลิงก์คลิปยูทูบ');
    if (list.some((v) => v.youtubeId === id)) throw new Error('มีคลิปนี้แล้ว');
    list.push({ youtubeId: id, durationSec: await readDuration(id, screen) });
    link.value = '';
    draw();
    changed();
  }) }, 'เพิ่มวิดีโอ');

  function draw() {
    const act = (text, label, work, disabled) => {
      const button = el('button', { className: 'btn', type: 'button', disabled, onclick: () => { work(); draw(); changed(); } }, text);
      button.setAttribute('aria-label', label);
      return button;
    };
    const swap = (i, j) => { [list[i], list[j]] = [list[j], list[i]]; };
    rows.replaceChildren(...list.map((v, i) => el('div', { className: 'row' }, el('b', {}, String(i + 1)),
      el('a', { href: 'https://youtu.be/' + v.youtubeId, target: '_blank', rel: 'noopener' }, 'youtu.be/' + v.youtubeId), clock(v.durationSec),
      act('↑', `เลื่อนคลิป ${i + 1} ขึ้น`, () => swap(i, i - 1), i === 0), act('↓', `เลื่อนคลิป ${i + 1} ลง`, () => swap(i, i + 1), i === list.length - 1),
      act('ลบ', `ลบคลิป ${i + 1}`, () => list.splice(i, 1)))));
  }
  draw();
  return { list, box: el('div', { className: 'stack' }, rows, el('div', { className: 'row' }, el('label', {}, 'ลิงก์ยูทูบ', link), add), screen, message) };
}

// เล่นคลิปแบบปิดเสียงสั้น ๆ เพื่อรู้ความยาว และรู้ว่าเจ้าของคลิปอนุญาตให้เล่นในเว็บนี้
async function readDuration(id, screen) {
  await loadYoutube();
  const target = el('div');
  screen.replaceChildren(target);
  screen.hidden = false;
  let player;
  let timer;
  leavePage = () => { clearInterval(timer); player?.destroy?.(); };
  try {
    return await new Promise((resolve, reject) => {
      player = new YT.Player(target, { host: 'https://www.youtube-nocookie.com', videoId: id, playerVars: { playsinline: 1, rel: 0 },
        events: { onReady: () => { player.mute(); player.playVideo(); }, onError: ({ data }) => reject(new Error(youtubeError(data))) } });
      timer = setInterval(() => { if (player.getDuration?.() > 0 && player.getCurrentTime() > 0) resolve(player.getDuration()); }, TICK_MS);
      setTimeout(() => reject(new Error('อ่านความยาวคลิปไม่ได้ ลองใหม่อีกครั้ง')), 60000);
    });
  } finally {
    closePage();
    screen.hidden = true;
  }
}

// ย่อรูปที่เครื่องก่อนส่ง ไฟล์เล็กลงและเปิดเร็วขึ้น
async function shrinkImage(file) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / picture.width, 2560 / picture.height);
  const canvas = el('canvas', { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}
