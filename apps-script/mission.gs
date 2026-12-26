// ภารกิจและการส่งงาน ทุกครั้งที่ส่งเป็นฉบับใหม่ ไม่เขียนทับของเดิม

const MAX_FILE = 14e6; // ความยาว base64 ของไฟล์ราว 10 MB
const FILE_KINDS = {
  sb3: { start: 'UEsDB', folder: 'ไฟล์ sb3', extension: '.sb3', type: 'application/octet-stream', error: 'ไฟล์นี้ไม่ใช่ไฟล์สแครช .sb3' },
  image: { start: '/9j/', folder: 'รูปชิ้นงาน', extension: '.jpg', type: 'image/jpeg', error: 'ไฟล์นี้ไม่ใช่รูปภาพ' },
};

function activeMissions(topicId) {
  return readCached('Missions').filter((m) => m.topic_id === topicId && m.active === true).sort((a, b) => a.sort - b.sort);
}

function activeQuestions(parentId) {
  return readCached('Questions').filter((q) => q.parent_id === parentId && q.active === true).sort((a, b) => a.sort - b.sort);
}

// ชิ้นงานหลักของเรื่อง คือไฟล์ .sb3 ที่ครูให้คะแนน ใบงานกระดาษไม่มี
function isMainWork(topic, mission) {
  return mission.counts_e1 === true || TASK_KINDS.includes(topic.kind);
}

function allRequiredSent(topicId, sentIds) {
  return activeMissions(topicId).every((m) => m.required !== true || sentIds.has(m.mission_id));
}

function submissionsOf(studentId) {
  return readTable('Submissions').filter((s) => String(s.student_id) === studentId);
}

// ส่งให้หน้านักเรียนโดยไม่มีเฉลย บอกถูกหรือยังไม่ถูกเฉพาะข้อที่ส่งแล้ว
function missionList(topic, submissions) {
  const answers = submissions.length ? readTable('Answers') : [];
  const allQuestions = readCached('Questions');
  return activeMissions(topic.topic_id).map((m) => {
    const sent = submissions.filter((s) => s.mission_id === m.mission_id);
    const show = (q) => ({ questionId: q.question_id, question: q.question, options: JSON.parse(q.options) });
    let questions = [];
    if (m.type === 'choice') {
      questions = sent.length
        ? answers.filter((a) => a.parent_id === sent[0].submission_id).map((a) => ({
          ...show(allQuestions.find((q) => q.question_id === a.question_id)), chosen: Number(a.answer), correct: a.auto_correct === true,
        }))
        : activeQuestions(m.mission_id).map(show);
    }
    return {
      missionId: m.mission_id,
      type: m.type,
      prompt: m.prompt,
      required: m.required === true,
      main: isMainWork(topic, m),
      questions,
      sent: sent.map((s) => ({ version: s.version, text: s.text, fileName: s.file_name })),
    };
  });
}

function submit(req, user) {
  if (user.role !== 'student') throw userError('ส่งงานได้เฉพาะนักเรียน');
  checkRequestId(req.requestId);
  const mission = readCached('Missions').find((m) => m.mission_id === req.missionId && m.active === true);
  if (!mission) throw userError('ภารกิจนี้เปลี่ยนแล้ว เปิดหน้าบทเรียนใหม่อีกครั้ง');
  const { topic, mine } = openTopic(mission.topic_id, user);
  if (!isLearned(topic, mine)) throw userError(topic.has_video === true ? 'ดูวิดีโอให้จบก่อน' : 'อ่านและกดเข้าใจแล้วก่อน');
  if (hasId('Submissions', req.requestId)) return {}; // เคยบันทึกแล้ว แต่หน้าเว็บไม่ได้รับคำตอบ

  const work = { text: '', file_id: '', file_name: '', file_size: '' };
  const answers = mission.type === 'choice' ? checkAnswers(req, mission, user.studentId) : [];
  if (mission.type === 'short') work.text = longText(req.text, 'คำตอบ', 2000);
  if (FILE_KINDS[mission.type]) Object.assign(work, saveWorkFile(req, user, mission)); // อัปโหลดก่อนล็อก เพื่อนจะได้ไม่ต้องรอ

  return once(req.requestId, () => {
    const sent = submissionsOf(user.studentId);
    const version = sent.filter((s) => s.mission_id === mission.mission_id).length + 1;
    if (mission.type === 'choice' && version > 1) throw userError('ส่งคำตอบแล้ว แก้ไม่ได้');
    if (answers.length && !hasId('Answers', req.requestId)) appendRows('Answers', answers);
    appendRows('Submissions', [{ submission_id: req.requestId, student_id: user.studentId, mission_id: mission.mission_id, version, at: isoAt(Date.now()), ...work }]);
    if (allRequiredSent(topic.topic_id, new Set([...sent.map((s) => s.mission_id), mission.mission_id]))) finishMissions(user.studentId, topic.topic_id);
    return {};
  });
}

function finishMissions(studentId, topicId) {
  return updateProgress(studentId, topicId, (row, now) => { row.missions_done_at = row.missions_done_at || now; });
}

function checkAnswers(req, mission, studentId) {
  return activeQuestions(mission.mission_id).map((q) => {
    const chosen = req.answers && req.answers[q.question_id];
    if (!Number.isInteger(chosen) || chosen < 0 || chosen >= JSON.parse(q.options).length) throw userError('ตอบให้ครบทุกข้อก่อนส่ง ถ้าครบแล้ว ให้เปิดหน้านี้ใหม่');
    return { parent_id: req.requestId, student_id: studentId, question_id: q.question_id, answer: String(chosen), auto_correct: String(chosen) === String(q.answer), teacher_correct: '' };
  });
}

function saveWorkFile(req, user, mission) {
  const kind = FILE_KINDS[mission.type];
  const content = String(req.file || '');
  const name = String(req.fileName || '').replace(/^[=+@-]+/, '').slice(-100);
  if (content.length > MAX_FILE) throw userError('ไฟล์ใหญ่เกิน 10 MB');
  if (!content.startsWith(kind.start) || (mission.type === 'sb3' && !/\.sb3$/i.test(name))) throw userError(kind.error);

  const cache = CacheService.getScriptCache();
  const bytes = Utilities.base64Decode(content);
  let id = cache.get('file_' + req.requestId);
  if (!id) {
    const fileName = [user.studentId, mission.topic_id, isoAt(Date.now()).slice(0, 19).replace(/\D/g, '')].join('-') + kind.extension;
    id = workFolder(kind.folder).createFile(Utilities.newBlob(bytes, kind.type, fileName)).getId();
    cache.put('file_' + req.requestId, id, 600);
  }
  return { file_id: id, file_name: name.replace(/\.\w+$/, '') + kind.extension, file_size: bytes.length };
}

// โฟลเดอร์ย่อยแยกตามชนิดงาน สร้างครั้งแรกครั้งเดียว
function workFolder(name) {
  const props = PropertiesService.getScriptProperties();
  const key = 'FOLDER_' + name;
  if (!props.getProperty(key)) {
    locked(() => { if (!props.getProperty(key)) props.setProperty(key, filesFolder().createFolder(name).getId()); });
  }
  return DriveApp.getFolderById(props.getProperty(key));
}

// งานที่ส่งและคะแนนของนักเรียนหนึ่งคน สำหรับหน้าครู
function studentWork(studentId) {
  const missions = new Map(readTable('Missions').map((m) => [m.mission_id, m]));
  const answers = readTable('Answers').filter((a) => String(a.student_id) === studentId);
  const questions = new Map(readTable('Questions').map((q) => [q.question_id, q]));
  const scores = {};
  for (const s of readTable('TopicScores').filter((s) => String(s.student_id) === studentId)) {
    scores[s.topic_id] = { score: s.score, full: s.full_score, notSubmitted: s.status === 'not_submitted' };
  }
  for (const s of readTable('RubricScores').filter((s) => String(s.student_id) === studentId)) {
    scores[s.topic_id] = { score: DIMENSIONS.reduce((sum, d) => sum + s[d], 0), full: RUBRIC_FULL, notSubmitted: false };
  }
  return {
    scores,
    submissions: submissionsOf(studentId).map((s) => {
      const mission = missions.get(s.mission_id);
      return {
        submissionId: s.submission_id,
        topicId: mission.topic_id,
        type: mission.type,
        prompt: mission.prompt,
        version: s.version,
        text: s.text,
        fileName: s.file_name,
        hasFile: s.file_id !== '',
        at: s.at,
        answers: answers.filter((a) => a.parent_id === s.submission_id).map((a) => ({
          question: questions.get(a.question_id).question, answer: JSON.parse(questions.get(a.question_id).options)[Number(a.answer)], correct: a.auto_correct === true,
        })),
      };
    }),
  };
}

function submissionFile(submissionId) {
  const row = readTable('Submissions').find((s) => s.submission_id === submissionId);
  if (!row || !row.file_id) throw userError('งานนี้ไม่มีไฟล์');
  return { data: fileData(row.file_id) };
}
