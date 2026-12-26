// คลิปวิดีโอและการบันทึกการดู

const EVENT_TYPES = ['play', 'pause', 'skip', 'end', 'leave'];
const MAX_EVENTS = 200;
const WATCH_SLACK_SEC = 30; // เผื่อเวลาส่งข้อมูลและเน็ตช้า
const END_SLACK_SEC = 3;

function lesson(topicId, user) {
  const topic = readTable('Topics').find((t) => t.topic_id === topicId);
  if (!topic || (topic.published !== true && user.role !== 'teacher')) return { title: '', videos: [] };
  const progress = readTable('VideoProgress').filter((p) => String(p.student_id) === user.studentId);
  const videos = readTable('Videos').filter((v) => v.topic_id === topicId && v.active === true).sort((a, b) => a.sort - b.sort);
  if (user.role === 'student') videos.forEach((v) => markOpened(user.studentId, v.video_id));
  return {
    title: topic.title,
    videos: videos.map((v) => ({
      videoId: v.video_id,
      youtubeId: v.youtube_id,
      durationSec: v.duration_sec,
      progress: watchState(progress.find((p) => p.video_id === v.video_id)),
    })),
  };
}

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
  if (!/^[\w-]{8,80}$/.test(req.batchId)) throw userError('รหัสคำขอไม่ถูกต้อง');
  const video = readTable('Videos').find((v) => v.video_id === req.videoId && v.active === true);
  const topic = video && readTable('Topics').find((t) => t.topic_id === video.topic_id);
  if (!topic || topic.published !== true) throw userError('คลิปนี้เปลี่ยนแล้ว เปิดหน้าบทเรียนใหม่อีกครั้ง');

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

  // หาแถวก่อนล็อก แถวไม่เคยถูกลบหรือสลับ ล็อกจึงสั้น
  let rows = readTable('VideoProgress');
  let index = rows.findIndex(isMine);
  const row = locked(() => {
    if (index < 0) {
      rows = readTable('VideoProgress');
      index = rows.findIndex(isMine);
    }
    const merged = mergeWatch(rows[index], req.state || {}, video, user.studentId, now, events[0]);
    if (index < 0) appendRows('VideoProgress', [merged]);
    else writeRows('VideoProgress', index + 2, [merged]);
    if (events.length && !hasId('VideoEvents', events[0].event_id)) appendRows('VideoEvents', events);
    return merged;
  });
  return { progress: watchState(row) };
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

// คลิปใหม่ได้รหัสใหม่ คลิปเดิมถูกปิดแต่ประวัติการดูยังอยู่
function saveVideo(req) {
  const topics = readTable('Topics');
  const topic = topics.find((t) => t.topic_id === req.topicId);
  if (!topic) throw userError('ไม่พบเรื่องนี้');
  if (!/^[\w-]{11}$/.test(req.youtubeId)) throw userError('ลิงก์ยูทูบไม่ถูกต้อง');
  const duration = Math.floor(positive(req.durationSec));
  if (duration < 5 || duration > 4 * 3600) throw userError('อ่านความยาวคลิปไม่ได้ กดเล่นคลิปก่อนแล้วลองใหม่');

  const videos = readTable('Videos');
  const videoId = 'V' + nextNumber(videos.map((v) => v.video_id));
  videos.filter((v) => v.topic_id === req.topicId).forEach((v) => { v.active = false; });
  videos.push({ video_id: videoId, topic_id: req.topicId, sort: 1, youtube_id: req.youtubeId, duration_sec: duration, active: true });
  writeTable('Videos', videos);
  topic.published = true;
  writeTable('Topics', topics);
  return { videoId };
}
