// ภาพรวมห้องของครู ส่งค่ารายคน หน้าเว็บเป็นผู้สรุปค่าเฉลี่ย

function overview(classId) {
  const topics = sortedTopics();
  const progress = readTable('Progress');
  const withRequired = topicsWithRequired();
  const byStudent = (rows) => {
    const groups = new Map();
    for (const row of rows) groups.set(String(row.student_id), [...(groups.get(String(row.student_id)) || []), row]);
    return (id) => groups.get(id) || [];
  };
  const videos = byStudent(readTable('VideoProgress'));
  const scoresOf = byStudent(readTable('TopicScores'));
  const rubrics = byStudent(readTable('RubricScores'));
  const submissions = byStudent(readTable('Submissions'));
  const missions = readCached('Missions');
  const mainIds = new Map(topics.map((t) => [t.topic_id, new Set(missions.filter((m) => m.topic_id === t.topic_id && isMainWork(t, m)).map((m) => m.mission_id))]));
  const students = new Map(readTable('Students').filter((s) => s.active === true).map((s) => [String(s.student_id), s]));
  const numbered = topics.filter((t) => !TASK_KINDS.includes(t.kind));
  const project = topics.find((t) => t.kind === 'project');

  return {
    waiting: waitingCounts(topics, classId),
    topics: topics.map((t) => ({ topicId: t.topic_id, kind: t.kind, sort: t.sort, title: t.title, hasVideo: t.has_video === true, fullScore: t.full_score })),
    students: readTable('Enrollments').filter((e) => e.class_id === classId && students.has(String(e.student_id))).map((e) => {
      const id = String(e.student_id);
      const sent = submissions(id);
      const points = scoresOf(id);
      const rubric = rubrics(id).find((r) => r.topic_id === project.topic_id);
      return {
        studentId: id,
        inSample: students.get(id).in_sample === true,
        topics: topicStates(topics, progressOf(id, progress), withRequired).map(({ topic, mine, state }) => ({
          state, learned: isLearned(topic, mine), sent: sent.some((s) => mainIds.get(topic.topic_id).has(s.mission_id)),
        })),
        watchedSec: videos(id).reduce((sum, v) => sum + v.watched_sec, 0),
        repeats: videos(id).reduce((sum, v) => sum + Math.max(0, v.views - 1), 0),
        // ว่าง = ยังไม่มีคะแนน ไม่แทนด้วย 0
        scores: numbered.map((t) => (points.find((s) => s.topic_id === t.topic_id) || { score: '' }).score),
        project: rubric ? DIMENSIONS.reduce((sum, d) => sum + rubric[d], 0) : '',
      };
    }),
  };
}
