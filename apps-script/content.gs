// จัดการเรื่องเรียนของครู: ชื่อ สรุป ภาพ วิดีโอ และคะแนนเต็ม

const MAX_IMAGES = 10;
const TASK_KINDS = ['pretest_work', 'project']; // ชิ้นงานก่อนเรียนและโครงงาน ให้คะแนนด้วยรูบริก

// ช่อง image_id เก็บรหัสภาพหลายภาพตามลำดับ คั่นด้วยช่องว่าง
const imageIds = (topic) => topic.image_id.split(' ').filter(Boolean);

// รหัสโปรเจกต์ Scratch ของเรื่อง เก็บในแท็บ Settings จะได้ไม่ต้องเพิ่มคอลัมน์ในชีตที่ใช้อยู่
function scratchOf(topicId) {
  const row = readCached('Settings').find((s) => s.key === 'scratch_' + topicId);
  return row ? String(row.value) : '';
}

function checkScratch(id) {
  if (id === '' || id === 'editor') return;
  if (!/^\d{1,15}$/.test(id)) throw userError('ลิงก์ Scratch ไม่ถูกต้อง');
  const res = UrlFetchApp.fetch('https://api.scratch.mit.edu/projects/' + id, { muteHttpExceptions: true });
  if (res.getResponseCode() === 404) throw userError('เปิดโปรเจกต์ Scratch นี้ไม่ได้ ตรวจลิงก์ และกด Share ในหน้าโปรเจกต์ก่อน');
}

function saveScratch(topicId, id) {
  const key = 'scratch_' + topicId;
  const index = readTable('Settings').findIndex((s) => s.key === key);
  if (index < 0) appendRows('Settings', [{ key, value: id }]);
  else writeRows('Settings', index + 2, [{ key, value: id }]);
}

function topicList() {
  return sortedTopics().map((t) => ({
    topicId: t.topic_id,
    kind: t.kind,
    sort: t.sort,
    title: t.title,
    summary: t.summary,
    imageIds: imageIds(t),
    imageId: imageIds(t)[0] || '', // หน้าเว็บรุ่นเดิมใช้ภาพเดียว
    imageSize: t.image_size,
    scratch: scratchOf(t.topic_id),
    hasVideo: t.has_video === true,
    fullScore: t.full_score,
    published: t.published === true,
    videos: activeClips(t.topic_id).map((v) => ({ youtubeId: v.youtube_id, durationSec: v.duration_sec })),
    missions: activeMissions(t.topic_id).map((m) => ({
      missionId: m.mission_id,
      type: m.type,
      prompt: m.prompt,
      required: m.required === true,
      main: isMainWork(t, m),
      questions: activeQuestions(m.mission_id).map((q) => ({ question: q.question, options: JSON.parse(q.options), answer: Number(q.answer) })),
    })),
  }));
}

// บันทึกแล้วนักเรียนเห็นทันที ถ้าเนื้อหายังไม่ครบ เรื่องนั้นเป็นฉบับร่าง
function saveTopic(req) {
  const topics = readTable('Topics');
  const topic = topics.find((t) => t.topic_id === req.topicId);
  if (!topic) throw userError('ไม่พบเรื่องนี้');
  const isTask = TASK_KINDS.includes(topic.kind);
  const clips = checkClips(req.videos);
  const missions = checkMissions(req.missions, topic);
  const summary = String(req.summary || '').trim() && longText(req.summary, 'สรุป', 1000);
  const oldImages = imageIds(topic);
  const images = Array.isArray(req.images) ? req.images : req.image ? [req.image] : oldImages; // req.image มาจากหน้าเว็บรุ่นเดิม
  if (images.length > MAX_IMAGES) throw userError('ใส่ภาพได้ไม่เกิน ' + MAX_IMAGES + ' ภาพ');
  if (images.some((i) => !oldImages.includes(i) && !String(i).startsWith('data:'))) throw userError('ภาพเปลี่ยนไปแล้ว เปิดหน้านี้ใหม่');
  if (![320, 480, 640].includes(req.imageSize)) throw userError('ขนาดภาพไม่ถูกต้อง');
  const oldScratch = scratchOf(req.topicId);
  const scratch = req.scratch === undefined ? oldScratch : String(req.scratch); // หน้าเว็บรุ่นเดิมไม่ส่งมา
  if (scratch !== oldScratch) checkScratch(scratch);
  if (!isTask && !(Number.isInteger(req.fullScore) && req.fullScore >= 1 && req.fullScore <= 100)) throw userError('คะแนนเต็มต้องเป็นเลข 1 ถึง 100');

  const next = {
    ...topic,
    title: cleanText(req.title, 'ชื่อเรื่อง'),
    summary,
    image_size: req.imageSize,
    has_video: req.hasVideo === true,
    full_score: isTask ? topic.full_score : req.fullScore,
  };
  if (next.full_score !== topic.full_score && readTable('TopicScores').some((s) => s.topic_id === req.topicId && s.score !== '')) {
    throw userError('ให้คะแนนเรื่องนี้ไปแล้ว เปลี่ยนคะแนนเต็มไม่ได้');
  }
  const videos = readTable('Videos');
  const clipIds = (rows) => rows.map((v) => v.youtube_id).join(' ');
  const oldClips = clipIds(videos.filter((v) => v.topic_id === req.topicId && v.active === true).sort((a, b) => a.sort - b.sort));
  const newClips = clipIds(clips);

  const plan = planMissions(topic, missions);
  if (req.confirmed !== true) {
    const videoChanged = next.has_video !== topic.has_video || newClips !== oldClips;
    const learners = new Set([
      ...(videoChanged ? readTable('Progress').filter((p) => p.topic_id === req.topicId && p.summary_first_at !== '') : []),
      ...(plan.changedIds.size ? readTable('Submissions').filter((s) => plan.changedIds.has(s.mission_id)) : []),
    ].map((row) => String(row.student_id))).size;
    if (learners) return { learners };
  }

  next.image_id = images.map((i) => (i.startsWith('data:') ? saveImage(i, req.topicId) : i)).join(' ');
  const missing = [];
  if (isTask && !next.image_id) missing.push('ภาพโจทย์');
  if (!isTask && !next.image_id && !summary) missing.push('สรุปหรืออินโฟกราฟิก');
  if (next.has_video && !clips.length) missing.push('วิดีโอ');
  next.published = missing.length === 0;

  if (newClips !== oldClips) writeTable('Videos', replaceClips(videos, req.topicId, clips));
  const changes = Object.keys(next).filter((field) => next[field] !== topic[field]).map((field) => [field, topic[field], next[field]]);
  if (newClips !== oldClips) changes.push(['videos', oldClips, newClips]);
  if (scratch !== oldScratch) {
    saveScratch(req.topicId, scratch);
    changes.push(['scratch', oldScratch, scratch]);
  }
  if (plan.log.length) {
    writeTable('Missions', plan.missions);
    writeTable('Questions', plan.questions);
    changes.push(...plan.log);
  }
  Object.assign(topic, next);
  writeTable('Topics', topics);
  logContent(req.topicId, changes);
  clearCached('Topics', 'Videos', 'Missions', 'Questions', 'Settings');
  return { published: next.published, missing };
}

// id คือรหัสเรื่องหรือรหัสแบบทดสอบ
function logContent(id, changes) {
  if (!changes.length) return;
  appendRows('ContentLog', changes.map(([field, before, after]) => ({
    at: isoAt(Date.now()), topic_id: id, field, old_value: String(before), new_value: String(after),
  })));
}

function checkClips(list) {
  const clips = (Array.isArray(list) ? list : []).map((c) => ({ youtube_id: String(c.youtubeId), duration_sec: Math.floor(positive(c.durationSec)) }));
  if (clips.length > 20) throw userError('ใส่ได้ไม่เกิน 20 คลิป');
  if (clips.some((c) => !/^[\w-]{11}$/.test(c.youtube_id))) throw userError('ลิงก์ยูทูบไม่ถูกต้อง');
  if (clips.some((c) => c.duration_sec < 5 || c.duration_sec > 4 * 3600)) throw userError('อ่านความยาวคลิปไม่ได้ ลบแล้วเพิ่มคลิปใหม่อีกครั้ง');
  if (new Set(clips.map((c) => c.youtube_id)).size < clips.length) throw userError('มีคลิปซ้ำกัน');
  return clips;
}

// คลิปเดิมใช้รหัสเดิม คลิปใหม่ได้รหัสใหม่ คลิปที่เอาออกถูกปิดแต่ประวัติการดูยังอยู่
function replaceClips(videos, topicId, clips) {
  const old = videos.filter((v) => v.topic_id === topicId);
  old.forEach((v) => { v.active = false; });
  clips.forEach((clip, i) => {
    let video = old.find((v) => v.youtube_id === clip.youtube_id);
    if (!video) {
      video = { video_id: 'V' + nextNumber(videos.map((v) => v.video_id)), topic_id: topicId };
      videos.push(video);
    }
    Object.assign(video, clip, { sort: i + 1, active: true });
  });
  return videos;
}

const MISSION_TYPES = ['choice', 'short', 'image', 'sb3'];

function checkMissions(list, topic) {
  const missions = (Array.isArray(list) ? list : []).map((m, i) => {
    const label = 'ภารกิจที่ ' + (i + 1) + ': ';
    if (!MISSION_TYPES.includes(m.type)) throw userError(label + 'ชนิดไม่ถูกต้อง');
    const questions = m.type === 'choice' ? checkQuestions(m.questions, label) : [];
    return { missionId: m.missionId, main: m.main === true, type: m.type, prompt: longText(m.prompt, label + 'คำถามหรือคำสั่ง', 1000), required: m.required === true, questions };
  });
  if (missions.length > 20) throw userError('ใส่ได้ไม่เกิน 20 ภารกิจ');
  if (topic.kind === 'worksheet') return missions.filter((m) => !m.main);
  const main = { prompt: '', ...missions.find((m) => m.main), main: true, type: 'sb3', required: true, questions: [] };
  return [main, ...(TASK_KINDS.includes(topic.kind) ? [] : missions.filter((m) => !m.main))];
}

// ข้อตอบสั้นมีเฉพาะในแบบทดสอบ และมีคำตอบที่ยอมรับได้หลายแบบ
function checkQuestions(list, label, allowShort) {
  if (!Array.isArray(list) || !list.length || list.length > 50) throw userError(label + 'ต้องมี 1 ถึง 50 ข้อ');
  return list.map((q, i) => {
    const place = label + 'ข้อ ' + (i + 1) + ' ';
    const question = longText(q.question, place + 'คำถาม', 500);
    if (allowShort && q.type === 'short') {
      const accepted = (Array.isArray(q.accepted) ? q.accepted : []).map((a) => String(a).trim()).filter(Boolean);
      if (!accepted.length || accepted.join('').length > 1000) throw userError(place + 'ยังไม่ได้ใส่คำตอบที่ถูก หรือใส่ยาวเกินไป');
      return { type: 'short', question, options: '', answer: JSON.stringify(accepted) };
    }
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o).trim()).filter(Boolean);
    if (options.length < 2 || options.length !== q.options.length) throw userError(place + 'ต้องมีตัวเลือกอย่างน้อย 2 ตัว และห้ามเว้นว่าง');
    if (!Number.isInteger(q.answer) || !options[q.answer]) throw userError(place + 'ยังไม่ได้เลือกเฉลย');
    return { type: 'choice', question, options: JSON.stringify(options), answer: String(q.answer) };
  });
}

// ภารกิจที่เอาออกถูกปิดแต่งานที่ส่งแล้วยังอยู่ ข้อสอบที่แก้ได้รหัสใหม่ คำตอบเดิมจึงยังคู่กับคำถามเดิม
function planMissions(topic, wanted) {
  const missions = readTable('Missions');
  const questions = readTable('Questions');
  const log = [];
  const changedIds = new Set();
  const old = missions.filter((m) => m.topic_id === topic.topic_id && m.active === true);
  const kept = new Set();
  wanted.forEach((want, i) => {
    let mission = old.find((m) => (want.main ? isMainWork(topic, m) : m.mission_id === want.missionId && m.type === want.type && !isMainWork(topic, m)) && !kept.has(m));
    const isNew = !mission;
    if (isNew) {
      mission = { mission_id: 'M' + nextNumber(missions.map((m) => m.mission_id)), topic_id: topic.topic_id, type: want.type, counts_e1: want.main && topic.kind === 'practice' };
      missions.push(mission);
      log.push(['missions', '', mission.mission_id + ' ' + want.type]);
    }
    kept.add(mission);
    const values = { sort: i + 1, prompt: want.prompt || mission.prompt || 'ส่งไฟล์สแครช .sb3 ของ' + topic.title, required: want.required, active: true };
    for (const field of ['prompt', 'required']) {
      if (!isNew && mission[field] !== values[field]) {
        log.push([mission.mission_id + '.' + field, mission[field], values[field]]);
        changedIds.add(mission.mission_id);
      }
    }
    if (!isNew && mission.sort !== values.sort) log.push([mission.mission_id + '.sort', mission.sort, values.sort]);
    Object.assign(mission, values);

    const before = replaceQuestions(questions, mission.mission_id, want.questions);
    if (before === null) return;
    if (!isNew) changedIds.add(mission.mission_id);
    log.push([mission.mission_id + '.questions', before, want.questions.length + ' ข้อ']);
  });
  old.filter((m) => !kept.has(m)).forEach((m) => {
    m.active = false;
    changedIds.add(m.mission_id);
    log.push(['missions', m.mission_id + ' ' + m.type, '']);
  });
  return { missions, questions, log, changedIds };
}

// ถ้าข้อสอบเปลี่ยน ปิดข้อเดิมแล้วเพิ่มข้อใหม่ และคืนรหัสข้อเดิม ถ้าไม่เปลี่ยนคืน null
function replaceQuestions(questions, parentId, wanted) {
  const same = (q) => q.type + q.question + q.options + q.answer;
  const active = questions.filter((q) => q.parent_id === parentId && q.active === true).sort((a, b) => a.sort - b.sort);
  if (active.map(same).join('\n') === wanted.map(same).join('\n')) return null;
  active.forEach((q) => { q.active = false; });
  wanted.forEach((q, i) => questions.push({ question_id: 'Q' + nextNumber(questions.map((x) => x.question_id)), parent_id: parentId, sort: i + 1, ...q, active: true }));
  return active.map((q) => q.question_id).join(' ');
}

function filesFolder() {
  const folderId = getSetting('files_folder').match(/[\w-]{25,}/);
  if (!folderId) throw userError('ยังไม่ได้ตั้งโฟลเดอร์เก็บไฟล์ในแท็บ Settings');
  return DriveApp.getFolderById(folderId[0]);
}

function fileData(fileId) {
  const blob = DriveApp.getFileById(fileId).getBlob();
  return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function saveImage(dataUrl, topicId) {
  const [head, content] = String(dataUrl).split(';base64,');
  const type = head.replace('data:', '');
  if (!content || !['image/jpeg', 'image/png', 'image/svg+xml'].includes(type)) throw userError('ไฟล์นี้ไม่ใช่รูปภาพ');
  if (content.length > 4e6) throw userError('รูปใหญ่เกินไป');
  const blob = Utilities.newBlob(Utilities.base64Decode(content), type, topicId + '-อินโฟกราฟิก.' + type.split(/[/+]/)[1]);
  return filesFolder().createFile(blob).getId();
}

// ไฟล์ในไดรฟ์ไม่แชร์สาธารณะ จึงส่งภาพผ่านหลังบ้านหลังตรวจสิทธิ์
function image(req, user) {
  const { topic } = openTopic(req.topicId, user);
  const ids = imageIds(topic);
  const id = req.imageId || ids[0]; // หน้าเว็บรุ่นเดิมไม่ส่งรหัสภาพ
  if (!id || !ids.includes(id)) throw userError('ไม่พบภาพนี้');
  return { data: fileData(id) };
}
