// คะแนนของครู: E1 เป็นตัวเลขรายตอน ก่อนเรียนและโครงงานใช้รูบริก เก็บประวัติการแก้ทุกครั้ง

const RUBRIC_FULL = 16;
const DIMENSIONS = ['d1', 'd2', 'd3', 'd4'];

// ส่งงานแล้วได้อย่างน้อย 5 ดาว ไม่ส่งได้ 0 ดาว ครูยังไม่ให้คะแนนยังไม่มีดาว
function workStars(score, full, sent) {
  if (score === '') return '';
  return sent ? Math.max(5, Math.round((score / full) * 10)) : 0;
}

function currentRubric() {
  const rows = readTable('Rubrics');
  const version = Math.max(...rows.map((r) => r.version));
  return rows.filter((r) => r.version === version).sort((a, b) => a.dimension - b.dimension);
}

function rubricText() {
  const rows = currentRubric();
  return { version: rows[0].version, locked: rows[0].locked === true, dimensions: rows.map((r) => ({ title: r.title, levels: [r.level_1, r.level_2, r.level_3, r.level_4] })) };
}

// แก้แล้วเป็นฉบับใหม่ ฉบับเดิมยังอยู่ในชีต ให้คะแนนชิ้นแรกแล้วแก้ไม่ได้
function saveRubric(req) {
  const old = rubricText();
  if (old.locked) throw userError('ให้คะแนนด้วยเกณฑ์นี้แล้ว แก้ไม่ได้');
  if (req.version !== old.version) throw userError('เกณฑ์ถูกแก้จากหน้าอื่นแล้ว เปิดหน้านี้ใหม่');
  const list = Array.isArray(req.dimensions) ? req.dimensions : [];
  if (list.length !== 4 || list.some((d) => !Array.isArray(d.levels) || d.levels.length !== 4)) throw userError('ต้องมี 4 ด้าน ด้านละ 4 ระดับ');
  const dimensions = list.map((d, i) => ({ title: cleanText(d.title, 'ชื่อด้านที่ ' + (i + 1)), levels: d.levels.map((text, n) => longText(text, 'คำอธิบายด้านที่ ' + (i + 1) + ' ระดับ ' + (n + 1), 500)) }));
  if (JSON.stringify(dimensions) === JSON.stringify(old.dimensions)) return { version: old.version };
  const version = old.version + 1;
  appendRows('Rubrics', dimensions.map(({ title, levels }, i) => ({
    version, dimension: i + 1, title, level_4: levels[3], level_3: levels[2], level_2: levels[1], level_1: levels[0], locked: false,
  })));
  return { version };
}

function lockRubric(version, isLocked) {
  const rows = readTable('Rubrics');
  rows.filter((r) => r.version === version).forEach((r) => { r.locked = isLocked; });
  writeTable('Rubrics', rows);
}

// ฉบับของชิ้นงานหลักที่แต่ละคนส่ง เรียงจากเก่าไปใหม่
function mainSubmissions(topic) {
  const ids = new Set(readTable('Missions').filter((m) => m.topic_id === topic.topic_id && isMainWork(topic, m)).map((m) => m.mission_id));
  const byStudent = new Map();
  for (const s of readTable('Submissions').filter((s) => ids.has(s.mission_id))) {
    const id = String(s.student_id);
    byStudent.set(id, [...(byStudent.get(id) || []), s]);
  }
  return byStudent;
}

// จำนวนคนในห้องที่ส่งแล้วและรอครูตรวจ เรียงตามเรื่อง ส่งฉบับใหม่หลังตรวจนับว่ารอตรวจอีกครั้ง
function waitingCounts(topics, classId) {
  const active = new Set(readTable('Students').filter((s) => s.active === true).map((s) => String(s.student_id)));
  const ids = readTable('Enrollments').map((e) => ({ ...e, id: String(e.student_id) })).filter((e) => e.class_id === classId && active.has(e.id)).map((e) => e.id);
  const graded = new Map([...readTable('TopicScores').filter((s) => s.score !== ''), ...readTable('RubricScores')].map((s) => [s.student_id + ' ' + s.topic_id, s.submission_id]));
  return topics.map((topic) => {
    const sent = mainSubmissions(topic);
    return ids.filter((id) => sent.has(id) && sent.get(id).pop().submission_id !== graded.get(id + ' ' + topic.topic_id)).length;
  });
}

const versionList = (versions) => versions.map((s) => ({ submissionId: s.submission_id, version: s.version, fileName: s.file_name, hasFile: s.file_id !== '' }));

function scores(req) {
  const topics = sortedTopics();
  const topic = topics.find((t) => t.topic_id === req.topicId);
  if (!topic) throw userError('ไม่พบเรื่องนี้');
  const isTask = TASK_KINDS.includes(topic.kind);
  const saved = new Map(readTable(isTask ? 'RubricScores' : 'TopicScores').filter((s) => s.topic_id === req.topicId).map((s) => [String(s.student_id), s]));
  const sent = mainSubmissions(topic);
  const progress = new Map(readTable('Progress').filter((p) => p.topic_id === req.topicId).map((p) => [String(p.student_id), p]));
  return {
    topics: topics.map((t) => ({ topicId: t.topic_id, kind: t.kind, sort: t.sort, title: t.title })),
    waiting: waitingCounts(topics, req.classId),
    fullScore: topic.full_score,
    rubric: isTask ? rubricText().dimensions : [],
    rubricVersion: isTask ? currentRubric()[0].version : '',
    students: readTable('Enrollments').filter((e) => e.class_id === req.classId).map((e) => {
      const id = String(e.student_id);
      const row = saved.get(id);
      const versions = sent.get(id) || [];
      const mine = progress.get(id);
      return {
        studentId: id,
        score: row && !isTask ? row.score : '',
        levels: row && isTask ? DIMENSIONS.map((d) => row[d]) : [],
        status: row && !isTask ? row.status : '',
        helpLevel: row ? row.help_level : '',
        note: row ? row.note : '',
        gradedId: row ? row.submission_id : '',
        stars: mine ? mine.work_stars : '',
        bonus: (mine && mine.bonus_stars) || 0,
        versions: versionList(versions),
      };
    }),
  };
}

// submissionId คือฉบับที่หน้าจอครูแสดงตอนตรวจ
// rows: [{ studentId, submissionId, score, status, levels, helpLevel, note, bonus }] ส่งเฉพาะช่องที่ต้องการแก้
function saveScores(req) {
  const topic = readTable('Topics').find((t) => t.topic_id === req.topicId);
  if (!topic) throw userError('ไม่พบเรื่องนี้');
  const isTask = TASK_KINDS.includes(topic.kind);
  const students = new Set(readTable('Students').map((s) => String(s.student_id)));
  const sent = mainSubmissions(topic);
  const list = Array.isArray(req.rows) ? req.rows : [];
  if (!list.length || list.length > 100 || list.some((r) => !students.has(r.studentId))) throw userError('รายชื่อนักเรียนไม่ถูกต้อง');

  const name = isTask ? 'RubricScores' : 'TopicScores';
  const rubric = isTask ? currentRubric() : [];
  if (isTask && req.rubricVersion !== rubric[0].version) throw userError('เกณฑ์รูบริกถูกแก้หลังเปิดหน้านี้ เปิดหน้านี้ใหม่แล้วให้คะแนนอีกครั้ง');
  const changes = list.map((row) => ({ row, values: isTask ? rubricValues(row, sent, rubric) : numberValues(row, topic, sent) }));

  const saved = readTable(name);
  const progress = readTable('Progress');
  const now = isoAt(Date.now());
  const log = [];
  const record = (studentId, field, before, after) => {
    if (before !== after) log.push({ at: now, student_id: studentId, topic_id: req.topicId, field, old_value: String(before), new_value: String(after) });
  };
  const stars = {};
  for (const { row, values } of changes) {
    const old = findOrAdd(saved, name, row.studentId, req.topicId);
    for (const [field, value] of Object.entries(values)) {
      if (!['submission_id', 'full_score', 'rubric_version'].includes(field)) record(row.studentId, field, old[field], value);
    }
    Object.assign(old, values, { updated_at: now });

    if (topic.kind === 'pretest_work') continue; // ชิ้นงานก่อนเรียนไม่ให้ดาว
    const mine = findOrAdd(progress, 'Progress', row.studentId, req.topicId);
    const wasSent = sent.has(row.studentId);
    const total = isTask ? DIMENSIONS.reduce((sum, d) => sum + old[d], 0) : old.score;
    mine.work_stars = old.status === 'not_submitted' ? 0 : workStars(total, topic.full_score, wasSent || topic.kind === 'worksheet' || total > 0);
    if (row.bonus !== undefined) {
      if (![0, 1].includes(row.bonus) || (row.bonus && !wasSent)) throw userError('ให้ดาวโบนัสได้ 1 ดาว เฉพาะคนที่ส่งงานแล้ว');
      record(row.studentId, 'bonus_stars', mine.bonus_stars || 0, row.bonus);
      mine.bonus_stars = row.bonus;
    }
    stars[row.studentId] = mine.work_stars;
  }

  if (isTask && rubric[0].locked !== true) lockRubric(rubric[0].version, true);
  writeTable(name, saved);
  if (topic.kind !== 'pretest_work') writeTable('Progress', progress);
  if (log.length) appendRows('ScoreLog', log);
  // ฉบับทั้งหมดตอนนี้ ให้หน้าเว็บขึ้น "ฉบับใหม่" ได้ทันทีถ้านักเรียนส่งเพิ่มระหว่างครูตรวจ
  return { stars, versions: Object.fromEntries(list.map((r) => [r.studentId, versionList(sent.get(r.studentId) || [])])) };
}

function findOrAdd(rows, name, studentId, topicId) {
  let row = rows.find((r) => String(r.student_id) === studentId && r.topic_id === topicId);
  if (!row) {
    row = { ...Object.fromEntries(TABLES[name].map((c) => [c, ''])), student_id: studentId, topic_id: topicId };
    rows.push(row);
  }
  return row;
}

// คะแนนผูกกับฉบับที่ครูเห็น ไม่ใช่ฉบับล่าสุดตอนบันทึก '' = ตอนนั้นยังไม่มีฉบับที่ส่ง
function gradedVersion(sent, row) {
  const versions = sent.get(row.studentId) || [];
  if (row.submissionId === undefined && versions.length) throw userError('หน้านี้เป็นรุ่นเก่า เปิดหน้านี้ใหม่แล้วบันทึกอีกครั้ง');
  const id = row.submissionId || '';
  if (id && !versions.some((s) => s.submission_id === id)) throw userError('ไม่พบฉบับที่ตรวจของนักเรียนคนนี้ เปิดหน้านี้ใหม่');
  return id;
}

function commonValues(row) {
  const values = {};
  if (row.helpLevel !== undefined) {
    if (!['', 0, 1, 2, 3].includes(row.helpLevel)) throw userError('ระดับความช่วยเหลือไม่ถูกต้อง');
    values.help_level = row.helpLevel;
  }
  if (row.note !== undefined) values.note = row.note === '' ? '' : longText(row.note, 'บันทึกการสังเกต', 500);
  return values;
}

// ช่องว่าง = ยังไม่ตรวจ, 0 = ได้ศูนย์, not_submitted = ครูบันทึกว่าไม่ส่งใบงาน
function numberValues(row, topic, sent) {
  const status = row.status || '';
  if (status && (status !== 'not_submitted' || topic.kind !== 'worksheet' || row.score !== '')) throw userError('บันทึกว่าไม่ส่งได้เฉพาะใบงานที่ไม่มีคะแนน');
  if (row.score !== '' && !(Number.isInteger(row.score) && row.score >= 0 && row.score <= topic.full_score)) throw userError('คะแนนต้องเป็นเลข 0 ถึง ' + topic.full_score);
  return { score: row.score, status, full_score: topic.full_score, submission_id: row.score === '' ? '' : gradedVersion(sent, row), ...commonValues(row) };
}

function rubricValues(row, sent, rubric) {
  if (!sent.has(row.studentId)) throw userError('คนนี้ยังไม่ส่งงาน');
  const submissionId = gradedVersion(sent, row);
  if (!submissionId) throw userError('ไม่พบฉบับที่ตรวจของนักเรียนคนนี้ เปิดหน้านี้ใหม่');
  const levels = Array.isArray(row.levels) ? row.levels : [];
  if (levels.length !== 4 || levels.some((n) => ![1, 2, 3, 4].includes(n))) throw userError('ให้คะแนนให้ครบทั้ง 4 ด้าน');
  return {
    ...Object.fromEntries(DIMENSIONS.map((d, i) => [d, levels[i]])),
    rubric_version: rubric[0].version,
    submission_id: submissionId,
    ...commonValues(row),
  };
}
