// หน้าของนักเรียน: หน้าแรก รายการเรื่อง และหน้าเรียนทีละขั้น ครูเปิดหน้าเรียนดูได้โดยไม่บันทึกอะไร

const UNIT_TITLE = 'การเขียนโปรแกรมเบื้องต้น';
const STATES = {
  done: ['จบแล้ว', 'p-ok'], learning: ['กำลังเรียน', 'p-now'], new: ['ยังไม่เริ่ม', 'p-todo'], locked: ['ล็อกอยู่', 'p-lock'], draft: ['ยังไม่เปิด', 'p-lock'],
};
const isTask = (topic) => ['pretest_work', 'project'].includes(topic.kind);
const badge = (topic) => ({ pretest_work: 'ก', project: '★' })[topic.kind] || String(topic.sort);
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);
const pill = ([text, color]) => el('span', { className: 'pill ' + color }, text);
const linkButton = (href, text, color = 'btn-pink') => el('a', { className: 'btn ' + color, href }, text);

function star() {
  const holder = el('span', { className: 'star' });
  holder.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#star"/></svg>';
  return holder;
}

// เครื่องหมายถูกเด้งครั้งเดียวเมื่อทำเสร็จ ไม่ใช้ดาว เพราะดาวคือดาวที่ได้จริง
function cheer() {
  const box = el('span', { className: 'cheer' }, '✓', ...Array.from({ length: 8 }, () => el('i')));
  box.setAttribute('aria-hidden', 'true');
  return box;
}

function bar(part, total) {
  const fill = el('span');
  fill.style.width = `${total ? Math.min(100, (part / total) * 100) : 0}%`;
  return el('div', { className: 'bar' }, fill);
}

// เปิดหน้าที่ต้องรอข้อมูลจากหลังบ้าน
function loadPage(work) {
  const page = el('div', { className: 'stack' });
  async function open() {
    const note = el('p', { className: 'message', role: 'status' });
    const box = el('section', { className: 'panel stack' }, note);
    page.replaceChildren(box);
    try {
      await waitFor(() => work(page), note, 'กำลังเปิด...');
    } catch (err) {
      say(note, 'bad', err.message);
      box.append(el('div', {}, el('button', { className: 'btn btn-pink', type: 'button', onclick: open }, 'ลองใหม่')));
      if (!box.isConnected) page.prepend(box); // มีข้อมูลเดิมแสดงอยู่ ไม่ลบทิ้ง
    }
  }
  open();
  return page;
}

// หน้าที่ดูอย่างเดียว: เปิดซ้ำแล้วเห็นข้อมูลล่าสุดที่มีทันที แล้ววาดใหม่ถ้าหลังบ้านมีข้อมูลใหม่กว่า
const lastReplies = new Map();
async function showLatest(action, data, draw) {
  const key = action + JSON.stringify(data);
  const old = lastReplies.get(key);
  const owner = user;
  if (old) draw(JSON.parse(old));
  const reply = await callAfterSaves(action, data);
  if (user !== owner) return; // ออกจากระบบไประหว่างรอ
  lastReplies.set(key, JSON.stringify(reply));
  if (lastReplies.get(key) !== old) draw(reply);
}

const isWatching = (topic) => topic.state === 'learning' && topic.hasVideo && !topic.videoDone;
const nextStep = (topic) => (isWatching(topic) ? 'ดูวิดีโอ' : topic.state === 'learning' && topic.learned ? 'ส่งงาน' : isTask(topic) ? 'อ่านโจทย์' : 'อ่านสรุป');
const currentTopic = (topics) => topics.find((t) => ['new', 'learning'].includes(t.state));
const goLearn = (topic) => (topic ? linkButton('#lesson/' + topic.topicId, 'ไปเรียนต่อ') : '');

function homePage() {
  const finishedTests = el('b', {}, '...'); // เติมทีหลัง หน้าแรกจะได้ไม่ต้องรอ
  showLatest('tests', {}, (tests) => { finishedTests.textContent = `ทำเสร็จแล้ว ${tests.filter((t) => t.attempts).length} ชุด`; }).catch(() => { finishedTests.textContent = '-'; });
  return loadPage((page) => showLatest('lessons', {}, (topics) => {
    const episodes = topics.filter((t) => !isTask(t));
    const finished = episodes.filter((t) => t.state === 'done').length;
    const [video, work, bonus] = [0, 1, 2].map((i) => sum(topics.map((t) => t.stars[i])));
    const now = currentTopic(topics);
    const ring = el('div', { className: 'ring' }, el('span', {}, `${finished}/${episodes.length}`));
    ring.style.setProperty('--p', (finished / episodes.length) * 100);
    page.replaceChildren(
      el('section', { className: 'panel wood hero' },
        el('div', {}, el('p', {}, UNIT_TITLE), el('h1', {}, 'สวัสดี ' + (user.nickname || user.name)),
          el('p', {}, now ? `ตอนนี้เรียนอยู่: ${now.title}` : 'เรียนครบทุกเรื่องที่เปิดแล้ว'),
          now ? el('p', {}, el('b', {}, 'ต้องทำต่อไป: ' + nextStep(now))) : ''),
        el('div', { className: 'stack' },
          el('div', { className: 'starbadge' }, star(), el('div', {}, el('small', {}, 'ดาวที่สะสมได้'), el('b', {}, `${video + work + bonus} ดาว`),
            el('small', {}, `ดูวิดีโอจบ ${video} · ภารกิจ ${work} · โบนัสครู ${bonus}`))),
          goLearn(now))),
      el('div', { className: 'stats' },
        el('div', { className: 'panel row' }, ring, el('div', {}, el('small', {}, 'ความคืบหน้ารวม'), el('b', {}, `เรียนจบ ${finished} เรื่อง`))),
        el('div', { className: 'panel' }, el('small', {}, 'ดูวิดีโอจบรอบแรก'), el('b', {}, `${topics.filter((t) => t.videoDone).length} เรื่อง`)),
        el('div', { className: 'panel' }, el('small', {}, 'แบบทดสอบ'), finishedTests)),
      table(['เรื่อง', 'สถานะ', 'ดาวที่ได้'], topics.map((t) => [isTask(t) ? t.title : `${t.sort} ${t.title}`, pill(STATES[t.state]), starText(t)])),
    );
  }));
}

function starText(topic) {
  if (topic.kind === 'pretest_work') return '-';
  const total = sum(topic.stars);
  if (total) return `${total} ดาว`;
  if (waitsForScore(topic)) return 'ส่งแล้ว รอตรวจ';
  return topic.state === 'learning' && topic.hasVideo ? 'รอดูจบ' : '-';
}

function lessonsPage() {
  return loadPage((page) => showLatest('lessons', {}, (topics) => {
    const now = currentTopic(topics);
    page.replaceChildren(
      el('div', { className: 'row spread' }, el('h2', {}, 'เรื่องที่จะเรียน'), goLearn(now)),
      el('div', { className: 'topic-grid' }, ...topics.map((topic, i) => topicCard(topic, topics[i - 1]))));
  }));
}

function topicCard(topic, previous) {
  const watching = isWatching(topic);
  const open = ['done', 'learning', 'new'].includes(topic.state);
  const parts = isTask(topic) ? ['โจทย์', topic.hasVideo && 'วิดีโอ', 'ส่งงาน']
    : ['สรุป', topic.hasVideo && 'วิดีโอ', topic.kind === 'worksheet' ? 'ใบงานกระดาษ' : 'ชิ้นงานฝึกปฏิบัติ'];
  return el('article', { className: 'panel stack topic ' + topic.state },
    el('div', { className: 'topic-top' }, el('span', { className: 'num-badge' }, badge(topic)),
      el('div', {}, el('h3', {}, topic.title), el('small', {}, watching ? `ดูวิดีโอแล้ว ${clock(topic.watchedSec)} จาก ${clock(topic.totalSec)}` : topic.state === 'learning' && topic.learned ? 'เหลือส่งงาน' : parts.filter(Boolean).join(' · ')))),
    watching ? bar(topic.watchedSec, topic.totalSec) : '',
    el('div', { className: 'row spread' }, pill(STATES[topic.state]),
      sum(topic.stars) ? el('span', { className: 'got' }, star(), `${sum(topic.stars)} ดาว`) : '',
      open ? linkButton('#lesson/' + topic.topicId, { done: 'ทบทวน', learning: 'เรียนต่อ', new: 'เริ่มเรียน' }[topic.state], topic.state === 'done' ? '' : 'btn-blue') : ''),
    waitsForScore(topic) ? el('small', {}, 'ส่งงานแล้ว รอตรวจ') : '',
    topic.state === 'locked' ? el('p', { className: 'lock-note' }, icon('lock'), `เรียน "${previous.title}" ให้จบก่อน`) : '');
}

function lessonPage(topicId) {
  const teacher = user.role === 'teacher';
  let lesson;
  let page;

  async function load(stepName) {
    lesson = await callApi('lesson', { topicId });
    if (page.isConnected) showStep(stepName || firstStep());
  }

  function firstStep() {
    if (!lesson.opened || lesson.done || (isTask(lesson) && !lesson.accepted)) return 'summary';
    if (lesson.learned) return 'mission';
    return lesson.hasVideo ? 'video' : 'summary';
  }

  const canOpen = {
    summary: () => true,
    video: () => teacher || !isTask(lesson) || lesson.accepted,
    mission: () => teacher || lesson.learned,
  };

  function showStep(name) {
    closePage(); // หยุดและบันทึกวิดีโอที่ค้างอยู่
    const names = ['summary', ...(lesson.hasVideo ? ['video'] : []), 'mission'];
    const labels = { summary: isTask(lesson) ? 'โจทย์' : 'สรุป', video: 'วิดีโอ', mission: isTask(lesson) ? 'ส่งงาน' : 'ภารกิจ' };
    const finished = { summary: lesson.opened, video: lesson.videoDone, mission: lesson.done };
    page.replaceChildren(
      el('p', {}, el('a', { href: teacher ? '#manage' : '#lessons' }, teacher ? '‹ กลับไปจัดการเรื่องเรียน (หน้านี้คือหน้าที่นักเรียนเห็น)' : '‹ กลับไปรายการเรื่อง')),
      el('h2', {}, isTask(lesson) ? lesson.title : `ตอนที่ ${lesson.sort} ${lesson.title}`),
      el('div', { className: 'steps' }, ...names.map((step) => {
        const button = el('button', { type: 'button', className: `step ${step === name ? 'now' : finished[step] ? 'done' : ''}`, disabled: !canOpen[step](), onclick: () => showStep(step) },
          finished[step] && step !== name ? el('span', {}, '✓') : icon(canOpen[step]() ? step : 'lock'), labels[step]);
        if (step === name) button.setAttribute('aria-current', 'step');
        return button;
      })),
      { summary: summaryStep, video: videoStep, mission: missionStep }[name]());
    if (name === 'video') showPlayer();
    else window.scrollTo({ top: 0 });
  }

  // จอเตี้ยก็เห็นวิดีโอพร้อมปุ่มเล่นทันที
  const showPlayer = () => page.querySelector('.video')?.scrollIntoView();

  function summaryStep() {
    if (!teacher) {
      saveApi('viewSummary', { topicId }).catch(() => {});
      lesson.opened = true;
    }
    const message = el('p', { className: 'message', role: 'status' });
    const text = lesson.hasVideo ? 'ไปดูวิดีโอ' : isTask(lesson) ? 'เข้าใจแล้ว ไปทำงาน' : 'เข้าใจแล้ว ไปทำภารกิจ';
    const next = lesson.hasVideo ? 'video' : 'mission';
    const mustAccept = !teacher && !lesson.accepted && (isTask(lesson) || !lesson.hasVideo);
    const go = el('button', { className: 'btn btn-pink', type: 'button', onclick: () => (mustAccept ? busy(go, message, 'กำลังบันทึก...', async () => {
      lesson = await saveApi('accept', { topicId });
      if (page.isConnected) showStep(next);
    }) : showStep(next)) }, text);
    return el('section', { className: 'panel stack summary' }, lesson.summary ? el('p', { className: 'summary-text' }, lesson.summary) : '',
      ...lesson.imageIds.map((id) => topicImage(topicId, id, lesson.imageSize)), go, message);
  }

  function videoStep(clip = lesson.videos.find((v) => v.open && !v.progress.done) || lesson.videos[0]) {
    if (!clip) return el('p', { className: 'panel' }, 'ยังไม่มีวิดีโอ');
    const box = el('div', { className: 'stack' });
    const last = clip === lesson.videos[lesson.videos.length - 1];
    const next = el('button', { className: 'btn btn-pink', type: 'button', disabled: !teacher && !clip.progress.done, onclick: async () => {
      next.disabled = true;
      await openNext(() => (last ? load('mission') : reloadClip(lesson.videos.indexOf(clip) + 1)));
      next.disabled = false;
    } }, last ? (isTask(lesson) ? 'ไปส่งงาน' : 'ไปทำภารกิจ') : 'ดูคลิปต่อไป');
    const note = el('p', { className: 'message', role: 'status' }, next.disabled ? 'ดูวิดีโอให้จบก่อน แล้วปุ่มนี้จะกดได้' : '');

    const openNext = (work) => waitFor(work, note, 'กำลังเปิด...').catch((err) => say(note, 'bad', err.message));

    async function reloadClip(index) {
      lesson = await callApi('lesson', { topicId });
      if (!page.isConnected) return;
      closePage();
      box.replaceWith(videoStep(lesson.videos[index]));
      showPlayer();
    }

    box.append(
      el('div', { className: 'row' }, ...lesson.videos.map((v, i) => el('button', {
        type: 'button', className: `pill ${v === clip ? 'p-now' : v.progress.done ? 'p-ok' : v.open ? 'p-todo' : 'p-lock'}`, disabled: !v.open || v === clip,
        onclick: () => openNext(() => reloadClip(i)),
      }, `วิดีโอ ${i + 1} · ${clock(v.durationSec)} · ${v === clip ? 'กำลังดู' : v.progress.done ? 'ดูจบแล้ว' : v.open ? 'ยังไม่จบ' : 'ล็อกอยู่'}`))),
      videoPlayer(clip, () => {
        next.disabled = false;
        say(note, 'ok', last ? 'เก่งมาก ดูครบแล้ว ได้ 10 ดาว' : 'ดูจบแล้ว ไปคลิปต่อไปได้เลย');
        if (last) note.before(cheer());
        next.scrollIntoView({ block: 'center' });
      }, () => { note.textContent = ''; }),
      el('div', { className: 'row' }, next, note));
    return box;
  }

  // สร้างครั้งเดียว สลับไปดูโจทย์หรือวิดีโอแล้วกลับมา ไฟล์ที่เลือกและงานที่กำลังส่งจะยังอยู่
  let missionView;
  const missionStep = () => (missionView = missionView || el('div', { className: 'stack' }, lesson.scratch ? scratchBox() : '', missionStage(lesson, (latest) => { lesson = latest; })));

  page = loadPage((box) => { page = box; return load(); });
  return page;
}

// ภาพอยู่ในไดรฟ์ที่ไม่แชร์ จึงขอผ่านหลังบ้านครั้งเดียวแล้วจำไว้ในเครื่อง
function topicImage(topicId, imageId, imageSize) {
  const img = el('img', { alt: 'อินโฟกราฟิกของเรื่องนี้', hidden: true });
  const note = el('p', { className: 'muted' });
  img.style.width = imageSize + 'px';
  const open = () => {
    note.textContent = 'กำลังเปิดภาพ...';
    loadImage(topicId, imageId).then((blob) => {
      img.src = URL.createObjectURL(blob);
      img.onload = () => URL.revokeObjectURL(img.src);
      img.hidden = false;
      note.remove();
    }).catch((err) => note.replaceChildren('เปิดภาพไม่ได้: ' + err.message, el('br'), el('button', { className: 'btn', type: 'button', onclick: open }, 'เปิดภาพอีกครั้ง')));
  };
  open();
  return el('div', { className: 'figure' }, img, note);
}

async function loadImage(topicId, imageId) {
  const cache = await caches.open('images_' + ENV);
  const key = '/topic-image/' + imageId;
  const saved = await cache.match(key);
  if (saved) return saved.blob();
  const { data } = await callApi('image', { topicId, imageId });
  const blob = await (await fetch(data)).blob();
  await cache.put(key, new Response(blob));
  return blob;
}

// เปิดแท็บใหม่ เด็กจึงสลับกลับมาดูวิดีโอซ้ำและส่งงานที่หน้าเดิมได้
function scratchBox() {
  const steps = ['Scratch จะเปิดเป็นแท็บใหม่ กดลงชื่อเข้าใช้ (Sign in) มุมขวาบน ด้วยชื่อและรหัส Scratch ที่คุณครูให้', 'ทำเสร็จแล้วกดเมนูไฟล์ (File) เลือกบันทึกลงคอมพิวเตอร์ (Save to your computer)', 'กลับมาที่แท็บนี้ แล้วส่งงาน'];
  return el('section', { className: 'panel stack' }, el('h3', {}, 'ทำงานใน Scratch'),
    el('div', {}, el('a', { className: 'btn btn-blue', href: 'https://scratch.mit.edu/projects/editor/', target: '_blank', rel: 'noopener' }, 'เปิด Scratch')),
    el('div', { className: 'rule' }, el('ol', {}, ...steps.map((step) => el('li', {}, step))), el('p', {}, el('b', {}, 'บันทึกงานก่อนปิดแท็บ Scratch ทุกครั้ง'))));
}
