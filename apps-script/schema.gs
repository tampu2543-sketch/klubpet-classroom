// โครงสร้างฐานข้อมูล: ชื่อแท็บและคอลัมน์ทั้งหมดอยู่ที่นี่ที่เดียว

const TABLES = {
  Settings: ['key', 'value'],
  Students: ['student_id', 'research_code', 'name', 'nickname', 'email', 'password_hash', 'password_salt', 'in_sample', 'active'],
  Classes: ['class_id', 'name', 'subject', 'active'],
  Enrollments: ['class_id', 'student_id'],

  Units: ['unit_id', 'subject', 'title', 'sort'],
  Topics: ['topic_id', 'unit_id', 'sort', 'kind', 'title', 'summary', 'image_id', 'image_size', 'has_video', 'full_score', 'published'],
  Videos: ['video_id', 'topic_id', 'sort', 'youtube_id', 'duration_sec', 'active'],
  Missions: ['mission_id', 'topic_id', 'sort', 'type', 'prompt', 'required', 'counts_e1', 'active'],
  Tests: ['test_id', 'unit_id', 'title', 'published'],
  Questions: ['question_id', 'parent_id', 'sort', 'type', 'question', 'options', 'answer', 'active'],
  Rubrics: ['version', 'dimension', 'title', 'level_4', 'level_3', 'level_2', 'level_1', 'locked'],
  ContentLog: ['at', 'topic_id', 'field', 'old_value', 'new_value'],

  Progress: ['student_id', 'topic_id', 'summary_first_at', 'summary_last_at', 'summary_views', 'accepted_at', 'video_done_at',
    'missions_done_at', 'unlocked_at', 'unlock_reason', 'video_stars', 'work_stars', 'bonus_stars'],
  VideoProgress: ['student_id', 'video_id', 'last_sec', 'max_sec', 'views', 'watched_sec', 'skip_attempts', 'first_at', 'done_at', 'last_at'],
  VideoEvents: ['event_id', 'student_id', 'video_id', 'at', 'type', 'from_sec', 'to_sec', 'round'],
  AccessLog: ['log_id', 'student_id', 'at', 'device', 'in_class'],

  Submissions: ['submission_id', 'student_id', 'mission_id', 'version', 'at', 'text', 'file_id', 'file_name', 'file_size'],
  TestAttempts: ['attempt_id', 'student_id', 'test_id', 'attempt_no', 'started_at', 'submitted_at', 'seconds', 'correct', 'total'],
  Answers: ['parent_id', 'student_id', 'question_id', 'answer', 'auto_correct', 'teacher_correct'],
  // status ใช้กับใบงานกระดาษ: not_submitted = ครูบันทึกว่าไม่ส่ง (score ต้องว่าง) ส่วน status ว่าง ดูที่ score: ว่าง = ยังไม่ได้กรอก, 0 = ได้ศูนย์
  TopicScores: ['student_id', 'topic_id', 'score', 'full_score', 'status', 'help_level', 'note', 'submission_id', 'updated_at'],
  RubricScores: ['student_id', 'topic_id', 'd1', 'd2', 'd3', 'd4', 'rubric_version', 'help_level', 'note', 'submission_id', 'updated_at'],
  ScoreLog: ['at', 'student_id', 'topic_id', 'field', 'old_value', 'new_value'],
};

// คอลัมน์ตัวเลขและจริง/เท็จ ที่เหลือเก็บเป็นข้อความ ชีตจะได้ไม่แปลงคำตอบอย่าง 1/2 หรือรหัส 007 เอง
const VALUE_COLUMNS = ['in_sample', 'active', 'published', 'has_video', 'required', 'counts_e1', 'locked', 'in_class', 'auto_correct', 'teacher_correct',
  'sort', 'image_size', 'full_score', 'duration_sec', 'version', 'dimension', 'summary_views', 'video_stars', 'work_stars', 'bonus_stars',
  'last_sec', 'max_sec', 'views', 'watched_sec', 'skip_attempts', 'from_sec', 'to_sec', 'round', 'file_size', 'attempt_no', 'seconds', 'correct', 'total',
  'score', 'help_level', 'd1', 'd2', 'd3', 'd4', 'rubric_version'];

// เนื้อหาตั้งต้นตามแผน ใช้เหมือนกันทั้งระบบทดลองและระบบจริง
const STARTING_ROWS = {
  Units: [['U1', 'วิทยาการคำนวณ', 'การเขียนโปรแกรมเบื้องต้น', 1]],
  Topics: [
    ['T0', 'U1', 0, 'pretest_work', 'ชิ้นงานก่อนเรียน', '', '', 480, false, 16, false],
    ['T1', 'U1', 1, 'worksheet', 'การรู้จักโปรแกรม Scratch และอัลกอริทึม', '', '', 480, true, 10, false],
    ['T2', 'U1', 2, 'practice', 'การเขียนแบบลำดับขั้นตอนโดยใช้บล็อกเหตุการณ์', '', '', 480, true, 15, false],
    ['T3', 'U1', 3, 'practice', 'การวนซ้ำใน Scratch', '', '', 480, true, 15, false],
    ['T4', 'U1', 4, 'practice', 'เงื่อนไขใน Scratch', '', '', 480, true, 15, false],
    ['T5', 'U1', 5, 'practice', 'ตัวแปรใน Scratch', '', '', 480, true, 15, false],
    ['T6', 'U1', 6, 'worksheet', 'การตรวจหาและแก้ไขข้อผิดพลาด (ดีบัก)', '', '', 480, true, 10, false],
    ['T7', 'U1', 7, 'project', 'โครงงานท้ายหน่วย', '', '', 480, false, 16, false],
  ],
  // ข้อความตรงตามตาราง 3.4 ของเล่มวิทยานิพนธ์ ห้ามแก้คำ
  Rubrics: [
    [1, 1, 'การออกแบบอัลกอริทึม',
      'สามารถวางแผนลำดับขั้นตอนการแก้ปัญหาได้ถูกต้อง ครบถ้วน และเรียงลำดับได้สมเหตุสมผลด้วยตนเอง',
      'สามารถวางแผนลำดับขั้นตอนได้ถูกต้องเกือบทั้งหมด แต่อาจมีบางส่วนที่สับสนและต้องได้รับคำแนะนำเล็กน้อย',
      'สามารถวางแผนลำดับขั้นตอนได้บางส่วน แต่ต้องได้รับคำแนะนำอย่างใกล้ชิดจึงจะสำเร็จ',
      'ไม่สามารถวางแผนลำดับขั้นตอนการแก้ปัญหาได้แม้จะได้รับคำแนะนำ', false],
    [1, 2, 'การใช้คำสั่งพื้นฐาน (Scratch)',
      'เลือกใช้บล็อกคำสั่งได้ถูกต้องตามเงื่อนไขที่กำหนด และโปรแกรมทำงานได้อย่างสมบูรณ์ทุกครั้ง',
      'เลือกใช้บล็อกคำสั่งได้ถูกต้องเป็นส่วนใหญ่ แต่มีบางจุดที่ทำงานผิดพลาดบ้างและแก้ไขได้เองเมื่อพบ',
      'เลือกใช้บล็อกคำสั่งได้ถูกต้องเพียงบางส่วน และต้องได้รับการช่วยเหลือในการเลือกบล็อกที่สำคัญ',
      'เลือกใช้บล็อกคำสั่งไม่ถูกต้อง และโปรแกรมไม่สามารถทำงานได้ตามเงื่อนไขที่กำหนด', false],
    [1, 3, 'การตรวจสอบข้อผิดพลาด (Debugging)',
      'สามารถระบุจุดผิดพลาดของโปรแกรมและแก้ไขให้กลับมาทำงานได้ถูกต้องด้วยตนเองอย่างรวดเร็ว',
      'สามารถระบุจุดผิดพลาดได้ แต่ต้องใช้เวลาหรือได้รับคำแนะนำเพียงเล็กน้อยในการแก้ไข',
      'พบจุดผิดพลาดแต่ไม่สามารถแก้ไขได้ด้วยตนเอง ต้องให้ครูหรือเพื่อนช่วยแนะนำขั้นตอนการแก้',
      'ไม่สามารถระบุจุดผิดพลาดของโปรแกรมได้', false],
    [1, 4, 'การสร้างสรรค์ชิ้นงาน',
      'ชิ้นงาน (เกมหรือแอนิเมชัน) มีความสมบูรณ์ แปลกใหม่ และมีการตกแต่งหรือเพิ่มเติมคำสั่งให้น่าสนใจ',
      'ชิ้นงานทำงานได้ครบตามโจทย์ที่กำหนด มีความพยายามในการตกแต่งหรือเพิ่มรายละเอียดเพิ่มเติม',
      'ชิ้นงานทำงานได้ตามโจทย์พื้นฐาน แต่ขาดรายละเอียดหรือความสมบูรณ์ในบางส่วน',
      'ชิ้นงานไม่เสร็จสมบูรณ์ตามโจทย์ที่กำหนด', false],
  ],
};

// สร้างเฉพาะแท็บที่ยังไม่มี แท็บเดิมไม่ถูกแก้ ถ้าหัวตารางไม่ตรงให้หยุด
function createTables(db) {
  for (const [name, columns] of Object.entries(TABLES)) {
    let sheet = db.getSheetByName(name);
    if (!sheet) {
      sheet = db.insertSheet(name, db.getSheets().length);
      sheet.deleteColumns(columns.length + 1, sheet.getMaxColumns() - columns.length);
      columns.forEach((column, i) => {
        if (!VALUE_COLUMNS.includes(column)) sheet.getRange(1, i + 1, sheet.getMaxRows()).setNumberFormat('@');
      });
      sheet.getRange(1, 1, 1, columns.length).setValues([columns]).setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
    const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    if (header.join() !== columns.join()) throw new Error('หัวตารางของแท็บ ' + name + ' ไม่ตรงกับโครงสร้าง');
    if (STARTING_ROWS[name] && sheet.getLastRow() === 1) addRows(sheet, STARTING_ROWS[name]);
  }
}

function addRows(sheet, rows) {
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}
