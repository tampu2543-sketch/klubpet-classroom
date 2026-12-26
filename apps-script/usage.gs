// การเข้าใช้ของนักเรียน และสรุปให้ครู

const DEVICES = ['computer', 'tablet', 'phone'];

function logAccess(studentId, req) {
  once(req.requestId, () => {
    appendRows('AccessLog', [{
      log_id: req.requestId,
      student_id: studentId,
      at: isoAt(Date.now()),
      device: DEVICES.includes(req.device) ? req.device : '',
    }]);
    return {};
  });
}

function usage(classId) {
  const ids = new Set(readTable('Enrollments').filter((e) => e.class_id === classId).map((e) => String(e.student_id)));
  const inClass = (row) => ids.has(String(row.student_id));
  const topics = sortedTopics();
  const progress = readTable('Progress');
  const withRequired = topicsWithRequired();
  const titles = new Map(topics.map((t) => [t.topic_id, t.title]));
  const videoTitles = new Map(readTable('Videos').map((v) => [v.video_id, titles.get(v.topic_id)]));
  return {
    lessons: [...ids].flatMap((studentId) => topicStates(topics, progressOf(studentId, progress), withRequired).map(({ topic, mine, state }) => ({
      studentId,
      topicId: topic.topic_id,
      title: topic.title,
      kind: topic.kind,
      state,
      opens: (mine && mine.summary_views) || 0,
      openedAt: mine ? mine.summary_first_at : '',
      videoStars: (mine && mine.video_stars) || 0,
      workStars: mine ? mine.work_stars : '',
      bonusStars: (mine && mine.bonus_stars) || 0,
      unlockReason: mine ? mine.unlock_reason : '',
    }))),
    accesses: readTable('AccessLog').filter(inClass).map((a) => ({ studentId: String(a.student_id), at: a.at, device: a.device })),
    videos: readTable('VideoProgress').filter(inClass).map((p) => ({
      studentId: String(p.student_id),
      title: videoTitles.get(p.video_id),
      views: p.views,
      watchedSec: p.watched_sec,
      skipAttempts: p.skip_attempts,
      firstAt: p.first_at,
      doneAt: p.done_at,
      lastAt: p.last_at,
    })),
  };
}
