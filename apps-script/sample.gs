// ข้อมูลตัวอย่างสำหรับระบบทดลองเท่านั้น ทุกคนและทุกคะแนนเป็นเรื่องสมมติ

// ครูกดรันครั้งเดียวในระบบทดลอง: สร้างแท็บที่ยังไม่มี แล้วใส่ข้อมูลตัวอย่าง
function setupTest() {
  const db = openDb();
  if (!db.getName().includes('(ทดลอง)')) throw new Error('ใช้ได้เฉพาะระบบทดลอง');
  createTables(db);
  if (db.getSheetByName('Students').getLastRow() > 1) {
    console.log('มีข้อมูลนักเรียนอยู่แล้ว จึงไม่ใส่ข้อมูลตัวอย่างซ้ำ');
    return;
  }
  const { Students, ...others } = SAMPLE_ROWS;
  for (const [name, rows] of Object.entries(others)) addRows(db.getSheetByName(name), rows);
  db.getSheetByName('Rubrics').getRange('H2:H5').setValue(true); // มีคะแนนรูบริกแล้ว เกณฑ์ต้องล็อก
  addRows(db.getSheetByName('Students'), Students); // ใส่ท้ายสุด ใช้บอกว่าใส่ครบแล้ว
  console.log('สร้างแท็บและใส่ข้อมูลตัวอย่างแล้ว ' + Object.keys(TABLES).length + ' แท็บ');
}

const sampleTime = (time) => '2026-01-05T' + time + ':00+07:00';

const SAMPLE_ROWS = {
  Classes: [['C1', 'ป.4/ตัวอย่าง', 'วิทยาการคำนวณ', true]],
  Enrollments: [['C1', '0001'], ['C1', '0002'], ['C1', '0003'], ['C1', '0004'], ['C1', '0005']],
  Students: [
    ['0001', 'S01', 'ตัวอย่าง หนึ่ง', 'หนึ่ง', 'sample1@example.com', '', '', true, true],
    ['0002', 'S02', 'ตัวอย่าง สอง', 'สอง', 'sample2@example.com', '', '', true, true],
    ['0003', 'S03', 'ตัวอย่าง สาม', 'สาม', 'sample3@example.com', '', '', true, true],
    ['0004', 'S04', 'ตัวอย่าง สี่', 'สี่', 'sample4@example.com', '', '', true, true],
    ['0005', 'S05', 'ตัวอย่าง ห้า', 'ห้า', 'sample5@example.com', '', '', false, true],
  ],
  Videos: [['V1', 'T1', 1, 'M7lc1UVf-VE', '', true]],
  Missions: [
    ['M0', 'T0', 1, 'sb3', 'ส่งชิ้นงานก่อนเรียน (ตัวอย่าง)', true, false, true],
    ['M1', 'T1', 1, 'choice', 'ตอบคำถามท้ายเรื่อง (ตัวอย่าง)', true, false, true],
    ['M2', 'T2', 1, 'sb3', 'ส่งชิ้นงานฝึกปฏิบัติ (ตัวอย่าง)', true, true, true],
    ['M7', 'T7', 1, 'sb3', 'ส่งโครงงาน (ตัวอย่าง)', true, false, true],
  ],
  Tests: [['X1', 'U1', 'แบบทดสอบตัวอย่าง', false]],
  Questions: [
    ['Q1', 'M1', 1, 'choice', 'ข้อนี้เป็นตัวอย่าง ให้เลือก ก', '["ก","ข","ค"]', '0', true],
    ['Q2', 'X1', 1, 'short', 'ข้อนี้เป็นตัวอย่าง ให้พิมพ์ 1/2', '', '["1/2"]', true],
  ],
  ContentLog: [[sampleTime('08:00'), 'T1', 'has_video', 'false', 'true']],
  Progress: [
    ['0001', 'T0', sampleTime('09:00'), sampleTime('09:00'), 1, sampleTime('09:01'), '', sampleTime('09:20'), '', '', '', '', ''],
    ['0001', 'T1', sampleTime('09:21'), sampleTime('09:21'), 1, '', sampleTime('09:30'), sampleTime('09:35'), '', '', 10, 8, 1],
    ['0001', 'T2', sampleTime('09:36'), sampleTime('09:36'), 1, '', '', sampleTime('09:50'), '', '', '', 8, ''],
    ['0002', 'T1', sampleTime('09:21'), sampleTime('09:40'), 2, '', '', '', '', '', '', 5, ''],
    ['0003', 'T2', '', '', 0, '', '', '', sampleTime('10:00'), 'ขาดเรียน (ตัวอย่าง)', '', '', ''],
  ],
  VideoProgress: [['0001', 'V1', 120, 120, 1, 125, 1, sampleTime('09:22'), sampleTime('09:30'), sampleTime('09:30')]],
  VideoEvents: [
    ['sample-event-1', '0001', 'V1', sampleTime('09:22'), 'play', 0, 0, 1],
    ['sample-event-2', '0001', 'V1', sampleTime('09:25'), 'skip', 40, 90, 1],
    ['sample-event-3', '0001', 'V1', sampleTime('09:30'), 'end', 120, 120, 1],
  ],
  AccessLog: [['sample-access-1', '0001', sampleTime('09:00'), 'tablet']],
  Submissions: [
    ['sample-send-0', '0001', 'M0', 1, sampleTime('09:20'), '', '', 'sample0.sb3', 1000],
    ['sample-send-1', '0001', 'M1', 1, sampleTime('09:35'), '', '', '', ''],
    ['sample-send-2', '0001', 'M2', 1, sampleTime('09:45'), '', '', 'sample1.sb3', 1000],
    ['sample-send-3', '0001', 'M2', 2, sampleTime('09:50'), '', '', 'sample2.sb3', 1200],
  ],
  TestAttempts: [['sample-test-1', '0001', 'X1', 1, sampleTime('10:00'), sampleTime('10:02'), 120, 1, 1]],
  Answers: [
    ['sample-send-1', '0001', 'Q1', '0', true, ''],
    ['sample-test-1', '0001', 'Q2', '1/2', true, ''],
  ],
  // ตอน 1: คนที่ 1 ได้ 8, คนที่ 2 ได้ 0, คนที่ 3 ไม่ส่ง, คนที่ 4 ครูจดบันทึกแล้วแต่ยังไม่ได้กรอกคะแนน, คนที่ 5 ยังไม่มีแถว
  TopicScores: [
    ['0001', 'T1', 8, 10, '', 0, '', '', sampleTime('11:00')],
    ['0002', 'T1', 0, 10, '', 3, '', '', sampleTime('11:00')],
    ['0003', 'T1', '', 10, 'not_submitted', '', '', '', sampleTime('11:00')],
    ['0004', 'T1', '', 10, '', '', 'รอตรวจ (ตัวอย่าง)', '', sampleTime('11:00')],
    ['0001', 'T2', 12, 15, '', 1, '', 'sample-send-3', sampleTime('11:05')],
  ],
  RubricScores: [['0001', 'T0', 2, 2, 1, 2, 1, 2, 'บันทึกตัวอย่าง', 'sample-send-0', sampleTime('11:10')]],
  ScoreLog: [
    [sampleTime('10:55'), '0001', 'T1', 'score', '', '7'],
    [sampleTime('11:00'), '0001', 'T1', 'score', '7', '8'],
    [sampleTime('11:00'), '0003', 'T1', 'status', '', 'not_submitted'],
  ],
};

// บทเรียนตัวอย่างสำหรับระบบทดลอง ให้ครูเห็นหน้าครบก่อนมีเนื้อหาจริง
const SAMPLE_LESSONS = [
  { topicId: 'T0', summary: '', hasVideo: false, videos: [], missions: [], picture: ['ชิ้นงานก่อนเรียน', '1 โจทย์: ทำให้แมวเดินและพูดทักทาย', '2 ทำเท่าที่ทำได้ตอนนี้', '3 บันทึกเป็นไฟล์ .sb3'] },
  { topicId: 'T1', summary: '(ตัวอย่าง) อัลกอริทึม คือ ลำดับขั้นตอนการทำงานที่ชัดเจน\nใน Scratch เราเอาบล็อกมาต่อกันเป็นลำดับ แล้วตัวละครจะทำตามจากบนลงล่าง', hasVideo: true,
    videos: [{ youtubeId: 'EqPC8JtXjMY', durationSec: 25 }, { youtubeId: 'CmLojqShAvA', durationSec: 16 }],
    missions: [
      { type: 'choice', prompt: '(ตัวอย่าง) ตอบคำถามท้ายเรื่อง', required: true, questions: [
        { question: 'อัลกอริทึม คืออะไร', options: ['ลำดับขั้นตอนการทำงาน', 'ชื่อตัวละคร', 'สีของบล็อก'], answer: 0 },
        { question: 'ตัวละครทำตามบล็อกจากไหนไปไหน', options: ['ล่างขึ้นบน', 'บนลงล่าง'], answer: 1 }] },
      { type: 'short', prompt: '(ตัวอย่าง) เล่าขั้นตอนการล้างมือสั้น ๆ', required: false },
    ], picture: ['อัลกอริทึมในชีวิตประจำวัน', '1 บีบยาสีฟัน', '2 แปรงฟันให้ทั่ว', '3 บ้วนปาก'] },
  { topicId: 'T2', summary: '(ตัวอย่าง) บล็อกเหตุการณ์บอกว่าโปรแกรมจะเริ่มเมื่อไร\nเช่น เมื่อคลิกธงเขียว หรือเมื่อกดปุ่ม', hasVideo: true,
    videos: [{ youtubeId: 'fQapAci7zao', durationSec: 46 }],
    missions: [{ main: true, type: 'sb3', prompt: '(ตัวอย่าง) ทำให้ตัวละครพูดทักทายเมื่อคลิกธงเขียว แล้วส่งไฟล์ .sb3', required: true }], picture: ['บล็อกเหตุการณ์', '1 เมื่อคลิกธงเขียว', '2 เมื่อกดปุ่มเว้นวรรค', '3 เมื่อคลิกตัวละคร'] },
  { topicId: 'T3', summary: '(ตัวอย่าง เรื่องที่ไม่มีวิดีโอ) ทำซ้ำ 10 ครั้ง คือสั่งให้บล็อกข้างในทำงานซ้ำได้หลายรอบ โดยไม่ต้องลากเพิ่ม', hasVideo: false, videos: [],
    missions: [
      { main: true, type: 'sb3', prompt: '(ตัวอย่าง) ใช้บล็อกทำซ้ำให้ตัวละครเดินเป็นรูปสี่เหลี่ยม แล้วส่งไฟล์ .sb3', required: true },
      { type: 'image', prompt: '(ตัวอย่าง) ถ่ายรูปหรือแคปหน้าจอผลงาน', required: false },
    ], picture: ['การวนซ้ำ', '1 ทำซ้ำ 4 ครั้ง', '2 เดิน 10 ก้าว', '3 หมุน 90 องศา'] },
];

function fillSampleLessons() {
  if (!openDb().getName().includes('(ทดลอง)')) throw userError('ใช้ได้เฉพาะระบบทดลอง');
  const topics = readTable('Topics');
  for (const { picture, ...lesson } of SAMPLE_LESSONS) {
    const topic = topics.find((t) => t.topic_id === lesson.topicId);
    saveTopic({
      ...lesson,
      missions: lesson.missions.map((m) => ({ ...m, missionId: (activeMissions(lesson.topicId).find((old) => old.prompt === m.prompt) || {}).mission_id })),
      title: topic.title,
      fullScore: topic.full_score,
      imageSize: 480,
      images: topic.image_id ? undefined : ['data:image/svg+xml;base64,' + Utilities.base64Encode(samplePicture(picture), Utilities.Charset.UTF_8)],
      confirmed: true,
    });
  }
  return {};
}

function fillSampleTest() {
  if (!openDb().getName().includes('(ทดลอง)')) throw userError('ใช้ได้เฉพาะระบบทดลอง');
  const title = '(ตัวอย่าง) ทบทวนลำดับขั้นตอนและการทำซ้ำ';
  const old = readTable('Tests').find((t) => t.title === title);
  return saveTest({
    testId: old && old.test_id, unitId: 'U1', title, published: true, confirmed: true, questions: [
      { type: 'choice', question: 'โปรแกรมใน Scratch ทำงานจากไหนไปไหน', options: ['ล่างขึ้นบน', 'บนลงล่าง', 'ขวาไปซ้าย'], answer: 1 },
      { type: 'choice', question: 'ถ้าอยากให้ตัวละครเดินซ้ำ 10 รอบ ใช้บล็อกใด', options: ['ทำซ้ำ', 'พูด', 'ซ่อน'], answer: 0 },
      { type: 'short', question: 'ทำซ้ำ 4 ครั้ง ครั้งละ 10 ก้าว ตัวละครเดินทั้งหมดกี่ก้าว', accepted: ['40', '40 ก้าว', 'สี่สิบ'] },
    ],
  });
}

// ข้อมูลตัวอย่างมีคะแนนรูบริกอยู่แล้ว เกณฑ์จึงล็อกตั้งแต่แรก ปลดเพื่อให้ครูลองแก้และเห็นการล็อก
function unlockTestRubric() {
  if (!openDb().getName().includes('(ทดลอง)')) throw userError('ใช้ได้เฉพาะระบบทดลอง');
  lockRubric(currentRubric()[0].version, false);
  return {};
}

function samplePicture([title, ...lines]) {
  const text = (value, y, size, color) => '<text x="320" y="' + y + '" font-size="' + size + '" fill="' + color + '" text-anchor="middle" font-family="sans-serif" font-weight="bold">' + value + '</text>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#CFEAFB"/><rect y="310" width="640" height="50" fill="#8B5A2B"/>'
    + text(title, 70, 36, '#174F85') + lines.map((line, i) => text(line, 145 + i * 55, 26, '#2E2438')).join('') + text('ภาพตัวอย่าง', 344, 22, '#FFF8EA') + '</svg>';
}

// นักเรียนสมมติ 35 คนที่พร้อมส่งชิ้นงานก่อนเรียน สำหรับทดสอบส่งพร้อมกันในระบบทดลอง
function startLoadTest() {
  const db = openDb();
  if (!db.getName().includes('(ทดลอง)')) throw userError('ใช้ได้เฉพาะระบบทดลอง');
  const topic = sortedTopics().find((t) => t.kind === 'pretest_work');
  const mission = activeMissions(topic.topic_id).find((m) => m.type === 'sb3');
  if (topic.published !== true || !mission) throw userError('กดใส่เนื้อหาตัวอย่างก่อน');
  const ids = Array.from({ length: 35 }, (_, i) => 'load' + String(i + 1).padStart(2, '0'));
  if (!hasId('Students', ids[0])) {
    const now = isoAt(Date.now());
    const empty = Object.fromEntries(TABLES.Progress.map((c) => [c, '']));
    appendRows('Classes', [{ class_id: 'LOAD', name: 'ทดสอบส่งพร้อมกัน', subject: 'ข้อมูลสมมติ', active: true }]);
    appendRows('Enrollments', ids.map((id) => ({ class_id: 'LOAD', student_id: id })));
    appendRows('Progress', ids.map((id) => ({ ...empty, student_id: id, topic_id: topic.topic_id, summary_first_at: now, accepted_at: now })));
    appendRows('Students', ids.map((id) => ({
      student_id: id, research_code: id, name: 'สมมติ ' + id.slice(4), nickname: '', email: id + '@example.com', password_hash: '', password_salt: '', in_sample: false, active: true,
    })));
  }
  clearCached('Enrollments');
  return { classId: 'LOAD', topicId: topic.topic_id, missionId: mission.mission_id, tokens: ids.map((id) => startSession({ role: 'student', email: id + '@example.com', studentId: id }).token) };
}
