// ส่งออกข้อมูลวิจัย ค่าเริ่มต้นมีเฉพาะรหัสวิจัย ช่องว่าง = ยังไม่มีข้อมูล ไม่เติม 0 แทน

const STATE_TEXT = { done: 'จบแล้ว', learning: 'กำลังเรียน', new: 'ยังไม่เริ่ม', locked: 'ล็อกอยู่', draft: 'ฉบับร่าง' };
const TYPE_TEXT = { choice: 'เลือกตอบ', short: 'ตอบสั้น', image: 'ส่งรูปชิ้นงาน', sb3: 'ส่งไฟล์ .sb3' };

function exportData(req) {
  const named = req.withNames === true;
  const classNames = new Map(readTable('Classes').map((c) => [c.class_id, c.name]));
  const inClasses = new Map();
  for (const e of readTable('Enrollments').filter((e) => !req.classId || e.class_id === req.classId)) {
    const id = String(e.student_id);
    inClasses.set(id, [...(inClasses.get(id) || []), classNames.get(e.class_id)]);
  }
  const students = readTable('Students').filter((s) => inClasses.has(String(s.student_id)))
    .map((s) => ({ ...s, id: String(s.student_id) })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const whoHeader = ['รหัสวิจัย', ...(named ? ['รหัสประจำตัว', 'ชื่อ'] : []), 'ห้อง', 'กลุ่มตัวอย่าง'];
  const who = new Map(students.map((s) => [s.id, [s.research_code, ...(named ? [s.id, s.name] : []), inClasses.get(s.id).join(' '), s.in_sample === true ? 1 : 0]]));
  // แถวของนักเรียนที่เลือก เรียงตามคนแล้วตามเวลา
  const eventRows = (name, at, values) => {
    const rows = readTable(name).filter((r) => who.has(String(r.student_id))).sort((a, b) => (a.student_id + ' ' + a[at] < b.student_id + ' ' + b[at] ? -1 : 1));
    return rows.map((r) => [...who.get(String(r.student_id)), ...values(r)]);
  };
  const tables = [scoreTable(students, who, whoHeader), topicTable(students, who, whoHeader)];

  const tests = new Map(readTable('Tests').map((t) => [t.test_id, t.title]));
  tables.push({ name: 'แบบทดสอบ', header: [...whoHeader, 'รหัสแบบทดสอบ', 'ชื่อแบบทดสอบ', 'ครั้งที่', 'ครั้งแรก', 'ข้อที่ถูก', 'จำนวนข้อ', 'ร้อยละ', 'เวลาที่ใช้_วินาที', 'เริ่มทำ', 'ส่ง'],
    rows: eventRows('TestAttempts', 'submitted_at', (a) => [a.test_id, tests.get(a.test_id), a.attempt_no, a.attempt_no === 1 ? 1 : 0, a.correct, a.total, round2(a.correct / a.total * 100), a.seconds, a.started_at, a.submitted_at]) });

  const missions = new Map(readTable('Missions').map((m) => [m.mission_id, m]));
  const topics = new Map(sortedTopics().map((t) => [t.topic_id, t]));
  // ชื่อไฟล์เด็กตั้งเอง อาจมีชื่อจริง จึงใส่เฉพาะเมื่อเลือกให้มีชื่อ
  tables.push({ name: 'ประวัติการส่งงาน', header: [...whoHeader, 'เรื่อง', 'ชนิดงาน', 'คำสั่ง', 'ฉบับที่', 'ส่งเมื่อ', 'ขนาดไฟล์_ไบต์', ...(named ? ['ชื่อไฟล์'] : [])],
    rows: eventRows('Submissions', 'at', (s) => {
      const mission = missions.get(s.mission_id);
      return [topics.get(mission.topic_id).title, TYPE_TEXT[mission.type], mission.prompt, s.version, s.at, s.file_size, ...(named ? [s.file_name] : [])];
    }) });
  tables.push({ name: 'การเข้าใช้', header: [...whoHeader, 'เข้าใช้เมื่อ', 'อุปกรณ์'], rows: eventRows('AccessLog', 'at', (a) => [a.at, a.device]) });
  return { tables };
}

const round2 = (n) => Math.round(n * 100) / 100;

function rowsByStudentTopic(name) {
  return new Map(readTable(name).map((r) => [r.student_id + ' ' + r.topic_id, r]));
}

// สรุปคะแนน คนละหนึ่งแถว E1 และ E2 แยกกัน
function scoreTable(students, who, whoHeader) {
  const topics = sortedTopics();
  const numbered = topics.filter((t) => !TASK_KINDS.includes(t.kind));
  const e1Full = numbered.reduce((sum, t) => sum + t.full_score, 0);
  const scores = rowsByStudentTopic('TopicScores');
  const rubrics = rowsByStudentTopic('RubricScores');
  const rubricCells = (row) => {
    const levels = row ? DIMENSIONS.map((d) => row[d]) : ['', '', '', ''];
    return { levels, total: row ? levels.reduce((sum, n) => sum + n, 0) : '', version: row ? row.rubric_version : '' };
  };
  const taskOf = (id, kind) => rubricCells(rubrics.get(id + ' ' + topics.find((t) => t.kind === kind).topic_id));
  const dims = (name) => [1, 2, 3, 4].map((n) => name + '_ด้าน' + n);
  return {
    name: 'สรุปคะแนน',
    header: [...whoHeader, ...dims('ก่อนเรียน'), 'ก่อนเรียน_รวม16', ...numbered.map((t) => 'ตอน' + t.sort + '_เต็ม' + t.full_score), 'จำนวนตอนที่มีคะแนน', 'E1_รวม' + e1Full, 'E1_ร้อยละ',
      ...dims('E2'), 'E2_รวม16', 'E2_ร้อยละ', 'คะแนนเก็บ20', 'คะแนนวิชารวม', 'เวอร์ชันรูบริก_ก่อนเรียน', 'เวอร์ชันรูบริก_โครงงาน'],
    rows: students.map(({ id }) => {
      const before = taskOf(id, 'pretest_work');
      const project = taskOf(id, 'project');
      const points = numbered.map((t) => (scores.get(id + ' ' + t.topic_id) || { score: '' }).score);
      const complete = !points.includes('');
      const e1 = complete ? points.reduce((sum, n) => sum + n, 0) : ''; // ขาดตอนใดตอนหนึ่ง ยังไม่สรุป E1
      const kept = project.total === '' ? '' : round2(project.total / RUBRIC_FULL * 20);
      return [...who.get(id), ...before.levels, before.total, ...points, points.filter((p) => p !== '').length, e1, complete ? round2(e1 / e1Full * 100) : '',
        ...project.levels, project.total, project.total === '' ? '' : round2(project.total / RUBRIC_FULL * 100), kept, complete && kept !== '' ? round2(e1 + kept) : '', before.version, project.version];
    }),
  };
}

// รายละเอียด หนึ่งแถวต่อนักเรียนต่อเรื่อง
function topicTable(students, who, whoHeader) {
  const topics = sortedTopics();
  const withRequired = topicsWithRequired();
  const progress = readTable('Progress');
  const scores = rowsByStudentTopic('TopicScores');
  const rubrics = rowsByStudentTopic('RubricScores');
  const topicOfVideo = new Map(readTable('Videos').map((v) => [v.video_id, v.topic_id]));
  const videos = readTable('VideoProgress');
  const missions = readTable('Missions');
  const mainOf = new Map(missions.map((m) => [m.mission_id, isMainWork(topics.find((t) => t.topic_id === m.topic_id), m) ? m.topic_id : '']));
  const submissions = readTable('Submissions');
  const versions = new Map(submissions.map((s) => [s.submission_id, s.version]));
  const sum = (rows, field) => rows.reduce((total, r) => total + r[field], 0);
  const times = (rows, field) => rows.map((r) => r[field]).filter((at) => at !== '').sort();

  const rows = students.flatMap(({ id }) => {
    const myVideos = videos.filter((v) => String(v.student_id) === id);
    const mySent = submissions.filter((s) => String(s.student_id) === id);
    return topicStates(topics, progressOf(id, progress), withRequired).map(({ topic, mine, state }) => {
      const p = (field) => (mine ? mine[field] : '');
      const watched = myVideos.filter((v) => topicOfVideo.get(v.video_id) === topic.topic_id);
      const sent = mySent.filter((s) => mainOf.get(s.mission_id) === topic.topic_id);
      const rubric = rubrics.get(id + ' ' + topic.topic_id);
      const row = rubric || scores.get(id + ' ' + topic.topic_id);
      const score = rubric ? sum(DIMENSIONS.map((d) => ({ n: rubric[d] })), 'n') : row ? row.score : '';
      return [...who.get(id), topic.sort, topic.title, STATE_TEXT[state],
        p('summary_views') || 0, p('summary_first_at'), p('summary_last_at'), p('accepted_at'),
        watched.length, sum(watched, 'views'), watched.reduce((n, v) => n + Math.max(0, v.views - 1), 0), round2(sum(watched, 'watched_sec') / 60), sum(watched, 'skip_attempts'),
        times(watched, 'first_at')[0] || '', p('video_done_at'), times(watched, 'last_at').pop() || '',
        p('missions_done_at'), sent.length, times(sent, 'at')[0] || '', times(sent, 'at').pop() || '',
        score, topic.full_score, score !== '' ? 'มีคะแนน' : row && row.status === 'not_submitted' ? 'ไม่ส่ง' : 'ยังไม่มีคะแนน',
        row ? versions.get(row.submission_id) || '' : '', rubric ? rubric.rubric_version : '', row ? row.help_level : '', row ? row.note : '',
        p('video_stars'), p('work_stars'), p('bonus_stars'), p('unlocked_at'), p('unlock_reason')];
    });
  });
  return {
    name: 'รายละเอียดรายเรื่อง',
    header: [...whoHeader, 'ลำดับเรื่อง', 'เรื่อง', 'สถานะ', 'เปิดอ่านสรุป_ครั้ง', 'เปิดอ่านครั้งแรก', 'เปิดอ่านล่าสุด', 'กดเข้าใจแล้ว',
      'คลิปที่เปิดดู', 'ดูวิดีโอ_ครั้ง', 'ดูซ้ำ_ครั้ง', 'ดูวิดีโอ_นาที', 'พยายามกรอข้าม_ครั้ง', 'เริ่มดูวิดีโอ', 'ดูจบรอบแรก', 'ดูวิดีโอล่าสุด',
      'ส่งภารกิจบังคับครบ', 'ชิ้นงานที่ส่ง_ฉบับ', 'ส่งชิ้นงานครั้งแรก', 'ส่งชิ้นงานล่าสุด', 'คะแนน', 'คะแนนเต็ม', 'สถานะคะแนน', 'ฉบับที่ตรวจ', 'เวอร์ชันรูบริก', 'ระดับความช่วยเหลือ', 'บันทึกการสังเกต',
      'ดาววิดีโอ', 'ดาวงาน', 'ดาวโบนัส', 'ครูปลดล็อกเมื่อ', 'เหตุผลที่ปลดล็อก'],
    rows,
  };
}
