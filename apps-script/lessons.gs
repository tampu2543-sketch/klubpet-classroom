// บทเรียนของนักเรียน: ลำดับการเปิดเรื่อง สรุป และความคืบหน้า

const VIDEO_STARS = 10;

function sortedTopics() {
  return readCached('Topics').sort((a, b) => a.sort - b.sort);
}

function activeClips(topicId) {
  return readCached('Videos').filter((v) => v.topic_id === topicId && v.active === true).sort((a, b) => a.sort - b.sort);
}

function progressOf(studentId, rows = readTable('Progress')) {
  return new Map(rows.filter((p) => String(p.student_id) === studentId).map((p) => [p.topic_id, p]));
}

// เรียนส่วนเนื้อหาครบแล้ว จึงทำภารกิจได้
function isLearned(topic, mine) {
  return !!mine && (mine.video_done_at !== '' || (topic.has_video !== true && mine.accepted_at !== ''));
}

// เรื่องที่มีภารกิจบังคับในเว็บ ใบงานกระดาษไม่นับ จึงไม่ต้องรอครูกรอกคะแนน
function topicsWithRequired() {
  return new Set(readCached('Missions').filter((m) => m.active === true && m.required === true).map((m) => m.topic_id));
}

// จบเรื่องเมื่อเรียนเนื้อหาและส่งภารกิจที่บังคับครบ เรื่องถัดไปจึงเปิด หรือครูปลดล็อก เรื่องที่เคยเปิดแล้วไม่ล็อกกลับ
function topicStates(topics, progress, withRequired = topicsWithRequired()) {
  let previousDone = true;
  return topics.map((topic) => {
    const mine = progress.get(topic.topic_id);
    const opened = !!mine && mine.summary_first_at !== '';
    const done = isLearned(topic, mine) && (mine.missions_done_at !== '' || !withRequired.has(topic.topic_id));
    let state = done ? 'done' : opened ? 'learning' : 'new';
    if (topic.published !== true) state = 'draft';
    else if (state === 'new' && !previousDone && !(mine && mine.unlocked_at)) state = 'locked';
    previousDone = done;
    return { topic, mine, state };
  });
}

// คืนเรื่องที่ผู้ใช้เปิดได้ ครูเปิดดูได้ทุกเรื่อง
function openTopic(topicId, user) {
  const states = topicStates(sortedTopics(), progressOf(user.studentId));
  const index = states.findIndex((s) => s.topic.topic_id === topicId);
  if (index < 0) throw userError('ไม่พบเรื่องนี้');
  if (user.role !== 'teacher' && ['draft', 'locked'].includes(states[index].state)) throw userError('เรื่องนี้ยังไม่เปิด เรียนเรื่องก่อนหน้าให้จบก่อน');
  return { ...states[index], next: states[index + 1] };
}

function lessons(user) {
  const watched = new Map(readTable('VideoProgress').filter((p) => String(p.student_id) === user.studentId).map((p) => [p.video_id, p.max_sec]));
  const sent = submissionsOf(user.studentId).map((s) => s.mission_id);
  const missions = readCached('Missions');
  return topicStates(sortedTopics(), progressOf(user.studentId)).map(({ topic, mine, state }) => {
    const mainIds = missions.filter((m) => m.topic_id === topic.topic_id && isMainWork(topic, m)).map((m) => m.mission_id);
    const clips = topic.has_video === true && state !== 'draft' ? activeClips(topic.topic_id) : [];
    return {
      topicId: topic.topic_id,
      kind: topic.kind,
      sort: topic.sort,
      title: topic.title,
      state,
      hasVideo: topic.has_video === true,
      videoDone: !!mine && mine.video_done_at !== '',
      watchedSec: clips.reduce((sum, v) => sum + (watched.get(v.video_id) || 0), 0),
      totalSec: clips.reduce((sum, v) => sum + v.duration_sec, 0),
      learned: isLearned(topic, mine),
      workSent: sent.some((id) => mainIds.includes(id)),
      graded: !!mine && mine.work_stars !== '',
      stars: ['video_stars', 'work_stars', 'bonus_stars'].map((column) => (mine && mine[column]) || 0),
    };
  });
}

function lesson(topicId, user) {
  let { topic, mine, state, next } = openTopic(topicId, user);
  const student = user.role === 'student';
  const clips = topic.has_video === true ? clipStates(topicId, user) : [];
  if (student) clips.filter((c) => c.open).forEach((c) => markOpened(user.studentId, c.videoId));

  // ทำครบแล้วแต่ยังไม่ได้บันทึก เช่น ครูลบคลิปหรือภารกิจที่เหลืออยู่ออก
  const videoLeft = student && (!mine || mine.video_done_at === '') && clips.length > 0 && clips.every((c) => c.progress.done);
  if (videoLeft) locked(() => finishVideos(user.studentId, topicId));
  const submissions = student ? submissionsOf(user.studentId) : [];
  const missionsLeft = student && (!mine || mine.missions_done_at === '') && topicsWithRequired().has(topicId)
    && allRequiredSent(topicId, new Set(submissions.map((s) => s.mission_id)));
  if (missionsLeft) locked(() => finishMissions(user.studentId, topicId));
  if (videoLeft || missionsLeft) ({ mine, state, next } = openTopic(topicId, user));

  const done = state === 'done';
  const learned = isLearned(topic, mine);
  return {
    topicId,
    kind: topic.kind,
    sort: topic.sort,
    title: topic.title,
    summary: topic.summary,
    imageIds: imageIds(topic),
    imageId: imageIds(topic)[0] || '', // หน้าเว็บรุ่นเดิมใช้ภาพเดียว
    imageSize: topic.image_size,
    hasVideo: topic.has_video === true,
    opened: !!mine && mine.summary_first_at !== '',
    accepted: !!mine && mine.accepted_at !== '',
    videoDone: !!mine && mine.video_done_at !== '',
    learned,
    workStars: mine ? mine.work_stars : '',
    bonusStars: (mine && mine.bonus_stars) || 0,
    done,
    missions: learned || !student ? missionList(topic, submissions) : [],
    videos: clips,
    scratch: (learned || !student) && scratchOf(topicId),
    nextId: done && next && next.topic.published === true ? next.topic.topic_id : '',
  };
}

// คลิปถัดไปเปิดเมื่อดูคลิปก่อนหน้าจบ คลิปที่ยังล็อกอยู่ไม่ส่งรหัสยูทูบไป
function clipStates(topicId, user) {
  const progress = readTable('VideoProgress').filter((p) => String(p.student_id) === user.studentId);
  let open = true;
  return activeClips(topicId).map((v) => {
    const row = progress.find((p) => p.video_id === v.video_id);
    const canOpen = open || !!row || user.role === 'teacher';
    const state = watchState(row);
    open = state.done;
    return { videoId: v.video_id, youtubeId: canOpen ? v.youtube_id : '', durationSec: v.duration_sec, open: canOpen, progress: state };
  });
}

// แก้แถวความคืบหน้าของนักเรียนหนึ่งคนในหนึ่งเรื่อง ต้องเรียกภายใน once หรือ locked
function updateProgress(studentId, topicId, change) {
  const rows = readTable('Progress');
  const index = rows.findIndex((p) => String(p.student_id) === studentId && p.topic_id === topicId);
  const row = rows[index] || { ...Object.fromEntries(TABLES.Progress.map((c) => [c, ''])), student_id: studentId, topic_id: topicId };
  change(row, isoAt(Date.now()));
  if (index < 0) appendRows('Progress', [row]);
  else writeRows('Progress', index + 2, [row]);
  return {};
}

function finishVideos(studentId, topicId) {
  return updateProgress(studentId, topicId, (row, now) => {
    row.video_done_at = row.video_done_at || now;
    row.video_stars = VIDEO_STARS;
  });
}

function viewSummary(req, user) {
  return studentStep(req, user, (row, now) => {
    row.summary_first_at = row.summary_first_at || now;
    row.summary_last_at = now;
    row.summary_views = (row.summary_views || 0) + 1;
  });
}

function accept(req, user) {
  return studentStep(req, user, (row, now) => { row.accepted_at = row.accepted_at || now; });
}

// ตอบกลับด้วยหน้าเรียนล่าสุด หน้าเว็บจะได้ไม่ต้องเรียกอีกครั้ง
function acceptAndShow(req, user) {
  accept(req, user);
  return lesson(req.topicId, user);
}

function studentStep(req, user, change) {
  if (user.role !== 'student') throw userError('บันทึกเฉพาะนักเรียน');
  return once(req.requestId, () => {
    openTopic(req.topicId, user); // ตรวจในล็อก ใช้ข้อมูลชุดเดียวกับที่จะแก้ จึงอ่านชีตครั้งเดียว
    return updateProgress(user.studentId, req.topicId, change);
  });
}

// ครูปลดล็อกรายคน ไม่ถือว่าส่งงานหรือดูวิดีโอเรื่องก่อนหน้าแล้ว
function unlock(req) {
  const reason = cleanText(req.reason, 'เหตุผลที่ปลดล็อก');
  if (!readTable('Students').some((s) => String(s.student_id) === req.studentId)) throw userError('ไม่พบนักเรียนคนนี้');
  const topic = topicStates(sortedTopics(), progressOf(req.studentId)).find((s) => s.topic.topic_id === req.topicId);
  if (!topic || topic.state !== 'locked') throw userError('เรื่องนี้ไม่ได้ล็อกอยู่');
  return updateProgress(req.studentId, req.topicId, (row, now) => {
    row.unlocked_at = now;
    row.unlock_reason = reason;
  });
}
