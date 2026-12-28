// คลิปวิดีโอและการบันทึกการดู

const EVENT_TYPES = ['play', 'pause', 'skip', 'end', 'leave'];
const MAX_EVENTS = 200;
const WATCH_SLACK_SEC = 30; // เผื่อเวลาส่งข้อมูลและเน็ตช้า
const END_SLACK_SEC = 3;

// จำเวลาที่เปิดครั้งแรก ใช้ตรวจว่าตำแหน่งที่ส่งมาไม่เร็วกว่าเวลาจริง
function markOpened(studentId, videoId) {
  const cache = CacheService.getScriptCache();
  const key = 'opened_' + studentId + '_' + videoId;
  if (!cache.get(key)) cache.put(key, String(Date.now()), SESSION_SECONDS);
}

function watchState(row) {
  return {
    lastSec: row ? row.last_sec : 0,
    maxSec: row ? row.max_sec : 0,
    views: row ? row.views : 0,
    watchedSec: row ? row.watched_sec : 0,
    skipAttempts: row ? row.skip_attempts : 0,
    done: !!row && row.done_at !== '',
  };
}

// req: { videoId, batchId, state, events } ส่งซ้ำได้ เพราะ state เป็นยอดสะสม และเหตุการณ์มีรหัสชุด
function watch(req, user) {
  if (user.role !== 'student') throw userError('บันทึกการดูเฉพาะนักเรียน');
  checkRequestId(req.batchId);
  const video = readCached('Videos').find((v) => v.video_id === req.videoId && v.active === true);
  if (!video) throw userError('คลิปนี้เปลี่ยนแล้ว เปิดหน้าบทเรียนใหม่อีกครั้ง');

  const now = Date.now();
  const isMine = (p) => String(p.student_id) === user.studentId && p.video_id === video.video_id;
  const events = (Array.isArray(req.events) ? req.events : [])
    .filter((e) => e && EVENT_TYPES.includes(e.type))
    .slice(0, MAX_EVENTS)
    .map((e, i) => ({
      event_id: req.batchId + '-' + i,
      student_id: user.studentId,
      video_id: video.video_id,
      at: isoAt(now - Math.min(positive(e.agoMs), 7 * 24 * 3600 * 1000)),
      type: e.type,
      from_sec: Math.min(positive(e.from), video.duration_sec),
      to_sec: Math.min(positive(e.to), video.duration_sec),
      round: positive(e.round),
    }));

  // จำเลขแถวไว้ ไม่ต้องอ่านทั้งตารางทุกครั้งที่ส่งยอด แต่ต้องเช็กก่อนว่าแถวนั้นเป็นของคนนี้จริง
  const cache = CacheService.getScriptCache();
  const rowKey = 'watchrow_' + PropertiesService.getScriptProperties().getProperty('SHEET_ID') + '_' + user.studentId + '_' + video.video_id;
  const findRow = () => readTable('VideoProgress').findIndex(isMine) + 2; // น้อยกว่า 2 คือยังไม่มีแถว
  let at = Number(cache.get(rowKey));
  if (at < 2) at = findRow();
  if (at < 2) requireClip(video, user);
  // แถวไม่เคยถูกลบหรือสลับ ในล็อกจึงอ่านใหม่เฉพาะแถวนี้ เพราะอีกคำขอของคนเดียวกันอาจเพิ่งเขียน
  const row = locked(() => {
    let old = at < 2 ? undefined : readRow('VideoProgress', at);
    if (!old || !isMine(old)) {
      at = findRow();
      old = at < 2 ? undefined : readRow('VideoProgress', at);
      if (!old) requireClip(video, user);
    }
    const merged = mergeWatch(old, req.state || {}, video, user.studentId, now, events[0]);
    if (at < 2) at = appendRows('VideoProgress', [merged]);
    else writeRows('VideoProgress', at, [merged]);
    if (events.length && !hasId('VideoEvents', events[0].event_id)) appendRows('VideoEvents', events);
    if (merged.done_at !== '') finishTopic(video.topic_id, user.studentId);
    return merged;
  });
  cache.put(rowKey, String(at), 600);
  return { progress: watchState(row) };
}

// เริ่มดูคลิปใหม่ได้เมื่อเรื่องเปิดแล้ว และดูคลิปก่อนหน้าจบ
function requireClip(video, user) {
  openTopic(video.topic_id, user);
  if (!clipStates(video.topic_id, user).some((c) => c.videoId === video.video_id && c.open)) throw userError('ดูคลิปก่อนหน้าให้จบก่อน');
}

// ดูครบทุกคลิปในรอบแรก ได้ดาววิดีโอครั้งเดียว
function finishTopic(topicId, studentId) {
  const done = new Set(readTable('VideoProgress').filter((p) => String(p.student_id) === studentId && p.done_at !== '').map((p) => p.video_id));
  if (!activeClips(topicId).every((v) => done.has(v.video_id))) return;
  const mine = progressOf(studentId).get(topicId);
  if (!mine || mine.video_done_at === '') finishVideos(studentId, topicId);
}

// รวมยอดใหม่กับของเดิม ยอดลดลงไม่ได้ และเพิ่มได้ไม่เกินเวลาที่ผ่านไปจริง
function mergeWatch(old, state, video, studentId, now, firstEvent) {
  const before = watchState(old);
  const opened = Number(CacheService.getScriptCache().get('opened_' + studentId + '_' + video.video_id)) || now;
  const since = old ? Date.parse(old.last_at) : opened;
  const allowed = Math.max(0, now - since) / 1000 + WATCH_SLACK_SEC;
  const grow = (value, base, limit) => Math.round(Math.max(base, Math.min(positive(value), base + limit)));

  const maxSec = Math.min(grow(state.maxSec, before.maxSec, allowed), video.duration_sec);
  const done = before.done || (state.done === true && maxSec >= video.duration_sec - END_SLACK_SEC);
  return {
    student_id: studentId,
    video_id: video.video_id,
    last_sec: Math.round(Math.min(positive(state.lastSec), done ? video.duration_sec : maxSec)),
    max_sec: maxSec,
    views: grow(state.views, before.views, 20),
    watched_sec: grow(state.watchedSec, before.watchedSec, allowed),
    skip_attempts: grow(state.skipAttempts, before.skipAttempts, 1000),
    first_at: old ? old.first_at : firstEvent ? firstEvent.at : isoAt(now),
    done_at: before.done ? old.done_at : done ? isoAt(now) : '',
    last_at: isoAt(now),
  };
}

function positive(value) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}
