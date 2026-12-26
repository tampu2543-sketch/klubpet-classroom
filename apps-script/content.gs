// จัดการเรื่องเรียนของครู: ชื่อ สรุป ภาพ วิดีโอ และคะแนนเต็ม

const TASK_KINDS = ['pretest_work', 'project']; // ชิ้นงานก่อนเรียนและโครงงาน ให้คะแนนด้วยรูบริก

function topicList() {
  return sortedTopics().map((t) => ({
    topicId: t.topic_id,
    kind: t.kind,
    sort: t.sort,
    title: t.title,
    summary: t.summary,
    imageId: t.image_id,
    imageSize: t.image_size,
    hasVideo: t.has_video === true,
    fullScore: t.full_score,
    published: t.published === true,
    videos: activeClips(t.topic_id).map((v) => ({ youtubeId: v.youtube_id, durationSec: v.duration_sec })),
  }));
}

// บันทึกแล้วนักเรียนเห็นทันที ถ้าเนื้อหายังไม่ครบ เรื่องนั้นเป็นฉบับร่าง
function saveTopic(req) {
  const topics = readTable('Topics');
  const topic = topics.find((t) => t.topic_id === req.topicId);
  if (!topic) throw userError('ไม่พบเรื่องนี้');
  const isTask = TASK_KINDS.includes(topic.kind);
  const clips = checkClips(req.videos);
  const summary = String(req.summary || '').trim();
  if (summary.length > 1000) throw userError('สรุปยาวเกิน 1,000 ตัวอักษร');
  if (summary.startsWith('=')) throw userError('สรุปห้ามขึ้นต้นด้วยเครื่องหมาย =');
  if (![320, 480, 640].includes(req.imageSize)) throw userError('ขนาดภาพไม่ถูกต้อง');
  if (!isTask && !(Number.isInteger(req.fullScore) && req.fullScore >= 1 && req.fullScore <= 100)) throw userError('คะแนนเต็มต้องเป็นเลข 1 ถึง 100');

  const next = {
    ...topic,
    title: cleanText(req.title, 'ชื่อเรื่อง'),
    summary,
    image_size: req.imageSize,
    has_video: req.hasVideo === true,
    full_score: isTask ? topic.full_score : req.fullScore,
  };
  const videos = readTable('Videos');
  const clipIds = (rows) => rows.map((v) => v.youtube_id).join(' ');
  const oldClips = clipIds(videos.filter((v) => v.topic_id === req.topicId && v.active === true).sort((a, b) => a.sort - b.sort));
  const newClips = clipIds(clips);

  const learners = readTable('Progress').filter((p) => p.topic_id === req.topicId && p.summary_first_at !== '').length;
  if (learners && req.confirmed !== true && (next.has_video !== topic.has_video || newClips !== oldClips)) return { learners };

  if (req.image) next.image_id = saveImage(req.image, req.topicId);
  const missing = [];
  if (isTask && !next.image_id) missing.push('ภาพโจทย์');
  if (!isTask && !next.image_id && !summary) missing.push('สรุปหรืออินโฟกราฟิก');
  if (next.has_video && !clips.length) missing.push('วิดีโอ');
  next.published = missing.length === 0;

  if (newClips !== oldClips) writeTable('Videos', replaceClips(videos, req.topicId, clips));
  const changes = Object.keys(next).filter((field) => next[field] !== topic[field]).map((field) => [field, topic[field], next[field]]);
  if (newClips !== oldClips) changes.push(['videos', oldClips, newClips]);
  Object.assign(topic, next);
  writeTable('Topics', topics);
  if (changes.length) {
    appendRows('ContentLog', changes.map(([field, before, after]) => ({
      at: isoAt(Date.now()), topic_id: req.topicId, field, old_value: String(before), new_value: String(after),
    })));
  }
  clearCached('Topics', 'Videos');
  return { published: next.published, missing };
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

function saveImage(dataUrl, topicId) {
  const [head, content] = String(dataUrl).split(';base64,');
  const type = head.replace('data:', '');
  if (!content || !['image/jpeg', 'image/png', 'image/svg+xml'].includes(type)) throw userError('ไฟล์นี้ไม่ใช่รูปภาพ');
  if (content.length > 4e6) throw userError('รูปใหญ่เกินไป');
  const folderId = getSetting('files_folder').match(/[\w-]{25,}/);
  if (!folderId) throw userError('ยังไม่ได้ตั้งโฟลเดอร์เก็บไฟล์ในแท็บ Settings');
  const blob = Utilities.newBlob(Utilities.base64Decode(content), type, topicId + '-อินโฟกราฟิก.' + type.split(/[/+]/)[1]);
  return DriveApp.getFolderById(folderId[0]).createFile(blob).getId();
}

// ไฟล์ในไดรฟ์ไม่แชร์สาธารณะ จึงส่งภาพผ่านหลังบ้านหลังตรวจสิทธิ์
function image(topicId, user) {
  const { topic } = openTopic(topicId, user);
  if (!topic.image_id) throw userError('เรื่องนี้ยังไม่มีภาพ');
  const blob = DriveApp.getFileById(topic.image_id).getBlob();
  return { data: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
